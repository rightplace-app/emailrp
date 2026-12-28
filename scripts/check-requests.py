#!/usr/bin/env python3
"""Checks the requests in docs/requests/*.md on the installed RightPlace.

  check-requests.py find [A B ...]              asks the skill search for each request
  check-requests.py run <resourceId> [A B ...]  runs the mail calls of each way

Only looks: `tidyMail` is called without `apply`, and writing, sending, moving and
deleting are never called. Prints request numbers, counts and error codes, never mail.
Results go to stdout as JSON lines; `--write` puts them into the tables.
`--mark=X` runs only the requests that carry this mark.
RPRP names the rprp to use.
"""
import datetime as dt, json, os, pathlib, re, shlex, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parent.parent / "docs" / "requests"
RPRP = os.environ.get("RPRP", "rprp")
ROW = re.compile(r"^\| ([A-I]\d+) \| (.*) \| (`[^|]*`) \| (.*?) \| (.*?) \| (.*?) \|$")


def rows(groups):
    for f in sorted(ROOT.glob("?.md")):
        if groups and f.stem not in groups:
            continue
        for line in f.read_text().splitlines():
            m = ROW.match(line)
            if m:
                yield dict(id=m[1], text=m[2], skills=re.findall(r"`([\w-]+)`", m[3]), way=m[4], found=m[5], run=m[6])


def write(results, column):
    for f in ROOT.glob("?.md"):
        out = []
        for line in f.read_text().splitlines():
            m = ROW.match(line)
            if m and m[1] in results:
                cells = list(m.groups())
                cells[column] = results[m[1]]
                line = "| " + " | ".join(cells) + " |"
            out.append(line)
        f.write_text("\n".join(out) + "\n")


def english(text):
    """The words an agent searches with: the English in brackets, else the request."""
    m = re.search(r"\(([^()]*)\)$", text)
    return m[1] if m else text


def search(query):
    p = subprocess.run([RPRP, "discover", "skill", "--query", query], capture_output=True, text=True, timeout=60)
    hits = re.findall(r"^## \d+\. `([^`]+)`.*?\*\*Applet:\*\* (\S+)", p.stdout, re.S | re.M)
    return [name if applet == "@rightplace/email" else applet + ":" + name for name, applet in hits]


def find(groups):
    def one(r):
        hits = search(english(r["text"]))
        place = next((i + 1 for i, h in enumerate(hits) if h in r["skills"]), 0)
        own = next((i + 1 for i, h in enumerate(hits) if ":" not in h), 0)
        return dict(id=r["id"], place=place, mail=own, first=hits[:3])
    with ThreadPoolExecutor(3) as pool:
        return list(pool.map(one, rows(groups)))


class Mail:
    """The calls of one way, on the accounts of one Email Resource."""

    def __init__(self, resource):
        self.resource = resource
        accounts = self.call("listAccounts", {})
        self.accounts = [a["id"] for a in accounts]
        self.values = dict(home=self.accounts[0], work=self.accounts[-1], me=accounts[0]["email"])
        sent = self.call("findMail", {"mailbox": "sent", "limit": 30, "read": 10, "server": "never"})
        mine = {a["email"].lower() for a in accounts}
        people = [t.split("<")[-1].strip("<> ") for m in sent["read"] for t in map(str, m["to"])]
        people = [p for p in people if "@" in p and p.lower() not in mine]
        person = next((p for p in people if self.call("findMail", {"from": p, "limit": 1, "server": "never"})["messages"]), None)
        senders = lambda **k: self.call("listSenders", k)["senders"]
        news, note = senders(category="newsletter", limit=5), senders(limit=5)
        self.values.update(
            person=person or note[0]["address"], company=note[0]["address"], domain=note[0]["address"].split("@")[-1],
            news=(news or note)[0]["address"], three=[s["address"] for s in note[:3]],
            word=max(re.findall(r"[A-Za-z]{4,}", " ".join(s["newestSubject"] or "" for s in note)) or ["project"], key=len))

    def call(self, verb, args):
        p = subprocess.run([RPRP, "call", "@rightplace/email." + verb, "--resource", self.resource, "--args", json.dumps(args), "--json"],
                           capture_output=True, text=True, timeout=150)
        try:
            got = json.loads(json.loads(p.stdout)["content"][0]["text"])
        except (ValueError, KeyError, IndexError):
            raise RuntimeError((re.findall(r"\[([A-Z_a-z]+)\]", p.stdout + p.stderr) or ["no answer"])[0])
        if isinstance(got, dict) and "kv_id" in got:
            raise RuntimeError("answer over the limit")
        return got

    def written(self, message):
        """Whether the mail has a text at all: some are sent empty."""
        b = self.call("getBody", {"messageId": message})
        return bool((b.get("bodyText") or b.get("bodyHtml") or "").strip())

    def value(self, v):
        return self.values[v[1:]] if v.startswith("$") else v

    def step(self, words, ids):
        """Runs one call; answers (ids for the next call, how many it found, what is wrong)."""
        verb, flags, opts = words[0], [], {}
        for w in words[1:]:
            k, eq, v = w.partition("=")
            opts.update({k: self.value(v)}) if eq else flags.append(k)
        wrong = []
        if verb == "F":
            a = {"limit": int(opts.get("n", 20)), "server": opts.get("srv", "never")}
            for short, name in dict(w="words", **{"from": "from"}, to="to", subj="subject", box="mailbox", acct="accountId").items():
                if short in opts:
                    a[name] = opts[short]
            for short in ("after", "before"):
                if short in opts:
                    v = opts[short]
                    a[short] = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=int(v[1:-1]))).strftime("%Y-%m-%dT%H:%M:%SZ") if v[0] == "-" else v
            for short, name in dict(unread="unread", star="starred", att="hasAttachment").items():
                if short in flags:
                    a[name] = True
            if "r" in opts:
                a["read"] = min(int(opts["r"]), 10)
            d = self.call("findMail", a)
            m = d["messages"]
            if a["server"] == "never":
                day = lambda s: s.replace(" ", "T")[:19]
                if len(m) > a["limit"]: wrong.append("more than the limit")
                if [x["date"] for x in m] != sorted((x["date"] for x in m), reverse=True): wrong.append("not newest first")
                if "from" in a and any(a["from"].lower() not in x["from"].lower() for x in m): wrong.append("another sender")
                if "subject" in a and any(a["subject"].lower() not in (x["subject"] or "").lower() for x in m): wrong.append("another subject")
                if "after" in a and any(day(x["date"]) < day(a["after"].rstrip("Z")) for x in m): wrong.append("too early")
                if "before" in a and any(day(x["date"]) >= day(a["before"].rstrip("Z")) for x in m): wrong.append("too late")
                if a.get("unread") and not all(x["unread"] for x in m): wrong.append("a read mail")
                if a.get("hasAttachment") and not all(x["hasAttachments"] for x in m): wrong.append("no attachment")
                if "accountId" in a and any(x["accountId"] != a["accountId"] for x in m): wrong.append("another account")
                if bool(d["read"]) != bool(a.get("read") and m): wrong.append("nothing read")
                if any(not x["text"] and not x["error"] and self.written(x["id"]) for x in d["read"]): wrong.append("a mail without its text")
            if d["errors"]: wrong.append("an account failed")
            return [(x["id"], x["threadId"], x["accountId"]) for x in m], len(m), wrong
        if verb == "R":
            a = {"messageIds": [i[0] for i in ids[:int(opts.get("n", 3))]]}
            if "links" in flags: a["includeLinks"] = True
            if "quoted" in flags: a["includeQuoted"] = True
            if "chars" in opts: a["maxChars"] = int(opts["chars"])
            d = self.call("readMessages", a)["messages"]
            if len(d) != len(a["messageIds"]): wrong.append("not all read")
            if "links" not in flags and any(x["links"] for x in d): wrong.append("links not asked for")
            return ids, len(d), wrong
        if verb == "RT":
            d = self.call("readMessages", {"threadId": ids[0][1]})["messages"]
            if [x["date"] for x in d] != sorted(x["date"] for x in d): wrong.append("not oldest first")
            return ids, len(d), wrong
        if verb == "N":
            a = {"withinHours": float(opts.get("h", 24)), "limit": int(opts.get("limit", 5))}
            for short, name in dict(text="text", subject="subject", **{"from": "from"}, acct="accountId").items():
                if short in opts: a[name] = opts[short]
            if "wait" in opts: a["waitSeconds"] = int(opts["wait"])
            d = self.call("findNewMail", a)
            if any(s["error"] for s in d["searched"]): wrong.append("an account failed")
            if d["messages"] and not (d["newestBody"] or {}).get("text"): wrong.append("a mail without text")
            return [(x["id"], x["threadId"], x["accountId"]) for x in d["messages"]], len(d["messages"]), wrong
        if verb == "W":
            a = {"waitingFor": flags[0], "limit": int(opts.get("n", 20))}
            for short, name in dict(days="withinDays", older="olderThanDays").items():
                if short in opts: a[name] = float(opts[short])
            if "everyone" in flags: a["everyone"] = True
            if "r" in opts: a["read"] = min(int(opts["r"]), 10)
            d = self.call("listWaiting", a)
            c = d["conversations"]
            if "older" in opts and any(x["daysWaiting"] < int(opts["older"]) for x in c): wrong.append("too new")
            if bool(d["read"]) != bool(a.get("read") and c): wrong.append("nothing read")
            return [(x["messageId"], x["threadId"], x["accountId"]) for x in c], len(c), wrong
        if verb == "S":
            a = {}
            for short, name in dict(cat="category", days="withinDays", n="limit", acct="accountId").items():
                if short in opts: a[name] = int(opts[short]) if short in ("days", "n") else opts[short]
            if "new" in flags: a["neverWrittenTo"] = True
            d = self.call("listSenders", a)["senders"]
            if [x["messages"] for x in d] != sorted((x["messages"] for x in d), reverse=True): wrong.append("not the most first")
            if "new" in flags and any(x["youWroteTo"] for x in d): wrong.append("one the user wrote to")
            return [(x["newestMessageId"], None, x["accountId"]) for x in d], len(d), wrong
        if verb == "T":
            a = {"action": flags[0]}
            for short, name in {"box": "mailbox", "cat": "category", "from": "from", "subj": "subject", "text": "text", "tag": "tag",
                                "older": "olderThanDays", "newer": "newerThanDays", "senders": "senders", "acct": "accountId"}.items():
                if short in opts: a[name] = float(opts[short]) if short in ("older", "newer") else opts[short]
            if "unread" in flags: a["unread"] = True
            if "read" in flags: a["unread"] = False
            if "withstar" in flags: a["includeStarred"] = True
            matched = 0
            if "ids" in flags:
                account = ids[0][2]
                runs = [{**a, "accountId": account, "messageIds": [i[0] for i in ids if i[2] == account][:20]}]
            else:
                runs = [a] if "accountId" in a else [{**a, "accountId": i} for i in self.accounts]
            for x in runs:
                d = self.call("tidyMail", x)  # never with `apply`: it only looks
                matched += d["matched"]
                if d["applied"]: wrong.append("CHANGED MAIL")
            return ids, matched, wrong
        if verb == "A":  # the files of the first mails: there, and what they say they are
            count = 0
            for i in ids[:3]:
                parts = self.call("listAttachmentParts", {"messageId": i[0]})
                parts = parts if isinstance(parts, list) else parts.get("parts", [])
                for part in parts[:2]:
                    f = self.call("readAttachment", {"messageId": i[0], "partSpec": part["partSpec"], "maxChars": 200})
                    head = pathlib.Path(f["path"]).read_bytes()[:512]
                    kind = (f["mimeType"] or "").lower() + " " + (f["filename"] or "").lower()
                    for name, start in (("pdf", b"%PDF"), ("jpeg", b"\xff\xd8"), ("png", b"\x89PNG"), ("sheet", b"PK"), (".docx", b"PK"), (".zip", b"PK")):
                        if name in kind and not head.lstrip().startswith(start): wrong.append(f"a file that is no {name}")
                    if not head: wrong.append("an empty file")
                    if "=?" in (f["filename"] or ""): wrong.append("a name not decoded")
                    count += 1
            return ids, count, wrong
        if verb == "PARTS":
            return ids, len(self.call("listAttachmentParts", {"messageId": ids[0][0]})), wrong
        if verb == "SV":
            d = self.call("searchServer", {"accountId": self.values["home"], "query": opts["q"], "limit": 5})
            d = d if isinstance(d, list) else d.get("messages", [])
            return [(x["id"], x.get("threadId"), self.values["home"]) for x in d], len(d), wrong
        if verb == "TL":
            d = [self.call("listTable", {"accountId": i, "mailbox": "inbox", "limit": 20}) for i in self.accounts]
            return ids, sum(len(x["threads"]) for x in d), wrong
        if verb == "CT":
            return ids, sum(len(self.call("listContacts", {"accountId": i, "limit": 20, **({"query": opts["query"]} if "query" in opts else {})})) for i in self.accounts), wrong
        each = dict(MB="listMailboxes", TG="listTags", DR="listDrafts", SS="syncStatus", TS="getTimeseries", TC="testConnection", SY="sync")
        if verb in each:
            d = [self.call(each[verb], {"accountId": i}) for i in self.accounts]
            if verb == "TC" and not all(x["ok"] for x in d): wrong.append("not connected")
            return ids, len(d), wrong
        if verb == "AC":
            return ids, len(self.call("listAccounts", {})), wrong
        return None

    def way(self, r):
        way = r["way"].strip("`")
        ids, ran, left, empty, wrong = [], 0, [], False, []
        start = time.time()
        for part in way.split(" > "):
            words = shlex.split(part)
            needs = words[0] in ("R", "RT", "PARTS", "A") or "ids" in words
            if needs and not ids:  # nothing like it in these accounts: the newest mail stands in
                empty = True
                ids = self.step(["F", "box=inbox", "n=3"] + (["att"] if words[0] in ("PARTS", "A") else []), [])[0]
            try:
                got = self.step(words, ids)
            except (RuntimeError, KeyError, TypeError, IndexError, subprocess.TimeoutExpired) as e:
                wrong.append(f"{words[0]}: {type(e).__name__} {e}"[:120])
                break
            if got is None:
                left.append(words[0])
                continue
            ids, count, bad = got
            ran += 1
            empty = empty or (count == 0 and words[0] in ("F", "N", "W", "S", "SV", "T"))
            wrong += bad
        return dict(id=r["id"], ran=ran, left=left, empty=empty, wrong=wrong, seconds=round(time.time() - start, 2))


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    marks = [a[7:] for a in sys.argv if a.startswith("--mark=")]
    save = "--write" in sys.argv
    if not args or args[0] not in ("find", "run"):
        sys.exit(__doc__)
    if args[0] == "find":
        got = find(args[1:])
        for g in got:
            print(json.dumps(g))
        if save:
            write({g["id"]: str(g["place"]) if g["place"] else "-" for g in got}, 4)
        n = len(got)
        print(f"{n} requests: first {sum(g['place'] == 1 for g in got)}, first three {sum(0 < g['place'] <= 3 for g in got)}, a mail skill first {sum(g['mail'] == 1 for g in got)}", file=sys.stderr)
        return
    mail = Mail(args[1])
    todo = [r for r in rows(args[2:]) if r["way"].startswith("`") and (not marks or r["run"] in marks)]
    with ThreadPoolExecutor(2) as pool:
        got = []
        for g in pool.map(mail.way, todo):
            got.append(g)
            print(json.dumps(g), flush=True)
    if save:
        mark = lambda g: "❌" if g["wrong"] else "" if not g["ran"] else ("🟡" if g["left"] else "✅") + ("·" if g["empty"] else "")
        write({g["id"]: mark(g) for g in got if mark(g)}, 5)
    print(f"{len(got)} ways: wrong {sum(bool(g['wrong']) for g in got)}, whole {sum(bool(g['ran']) and not g['left'] and not g['wrong'] for g in got)}", file=sys.stderr)


main()
