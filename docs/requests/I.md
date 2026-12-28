# I. Short, misspelt and follow-up requests

How to read this table: [requests.md](../requests.md). 62 requests.

| | Request | Skill | Way | Found | Run |
|---|---|---|---|---|---|
| I1 | 메일 (my email) | `inspect-inbox` | `F box=inbox n=10` | 1 | ✅ |
| I2 | 멜 확인좀 (check my email) | `inspect-inbox` | `F box=inbox n=10` | 1 | ✅ |
| I3 | 이메일 왓어? (did an email come) | `inspect-inbox` | `N h=2` | 1 | ✅ |
| I4 | 인증버노 온거 (the verification code that came by email) | `inspect-inbox` | `N text=code` | 1 | ✅ |
| I5 | 스퀘어라이트 말고 메일 서버에서 찾아 (search on the mail server, not in the local database) | `find-email` | `F w=invoice srv=always` | 1 | ✅ |
| I6 | 샌한테 답장 (reply to Sam by email) | `compose-email` | `F from=$person n=1 r=1 > D reply` | 1 | 📝 |
| I7 | 앤아가 보낸거 (the email from Anna) | `find-email` | `F from=$person n=3` | 1 | ✅ |
| I8 | 그거 말고 그 전 메일 (not that email, the one before) | `find-email`, `inspect-inbox` | `F box=inbox n=2` | 1 | ✅ |
| I9 | 아니 다른 사람. 같은 회사인데 (no, another person of the same company, find their email) | `find-email` | `F from=$domain` | 2 | ✅ |
| I10 | 더 예전 거 (an older email than that) | `find-email` | `F from=$company before=-90d` | 2 | ✅ |
| I11 | 다시 찾아봐 분명히 있어 (look again, that email surely exists) | `find-email`, `mail-trouble` | `F w=$word srv=always` | 1 | ✅ |
| I12 | 아 맞다 그 사람 이름이 존이었어 (the email I meant was from a person called John) | `find-email` | `F from=john` | 1 | ✅ |
| I13 | 날짜는 틀릴 수 있어 (the date of the email I gave may be wrong) | `find-email` | `F w=$word` | 6 | ✅ |
| I14 | 이거 말고 첨부 있는 걸로 (not this email, the one with the attachment) | `find-email`, `mail-attachments` | `F att from=$company` | 1 | ✅· |
| I15 | 그 메일에 뭐라고 써 있어? (what does that email say) | `inspect-inbox`, `mail-digest` | `F box=inbox n=1 r=1` | 1 | ✅ |
| I16 | 왜? 이유도 메일에 있어? (is the reason also in the email) | `mail-digest`, `inspect-inbox` | `F box=inbox n=1 > RT` | 1 | ✅ |
| I17 | 그 사람한테 전화번호 물어봐 (ask that person for their phone number by email) | `compose-email` | `D reply` | 6 | 📝 |
| I18 | 좋아 그렇게 답해 (fine, reply to the email like that) | `compose-email`, `send-via-smtp` | `D reply` | 1 | 📝 |
| I19 | 내용은 네가 알아서 (write the email, the content is up to you) | `compose-email` | `D reply` | 1 | 📝 |
| I20 | 아니 그냥 두 줄로 (no, just two lines for the email draft) | `compose-email` | `D edit` | 1 | 📝 |
| I21 | 취소. 안 보내 (cancel, do not send the email) | `send-via-smtp`, `compose-email` | `DR` | 1 | ✅ |
| I22 | 그 초안 버려 (throw that email draft away) | `compose-email` | `DR > DD` | 1 | 📝 |
| I23 | 전부 다? 아니 광고만 (all emails, no, only the ads, clean them up) | `mail-cleanup` | `T trash box=inbox cat=newsletter` | 1 | ✅ |
| I24 | 응 지워 (yes, delete those emails) | `mail-cleanup`, `inspect-inbox` | `T trash ids` | 1 | ✅· |
| I25 | 아니야 그건 지우지 마 (no, do not delete that email) | `mail-cleanup`, `inspect-inbox` | `F box=inbox n=1` | 1 | ✅ |
| I26 | 방금 뭐 한 거야? 메일에 (what did you just do to my email) | `mail-cleanup`, `inspect-inbox` | `F box=trash n=5` | 3 | ✅ |
| I27 | 다 했어? 메일 정리 (are you done cleaning up my email) | `mail-cleanup` | `S` | 1 | ✅ |
| I28 | 얼마나 걸려 메일 다 읽는 데 (how long does it take to read all my email) | `mail-digest`, `inspect-inbox` | `MB` | 1 | ✅ |
| I29 | 요약 말고 원문 (not the summary, the full email) | `inspect-inbox`, `mail-digest` | `F box=inbox n=1 > R chars=20000` | 1 | ✅ |
| I30 | 짧게. 더 짧게 (a much shorter summary of the email) | `mail-digest` | `F box=inbox n=1 r=1` | 1 | ✅ |
| I31 | 한국말로 (tell me in Korean what the email says) | `mail-digest` | `F box=inbox n=1 r=1` | 1 | ✅ |
| I32 | 급해! 비행기 표 메일!! (urgent, the email with my flight ticket) | `find-email` | `F w=flight r=3` | 1 | ✅ |
| I33 | 운전 중이야 새 메일 읽어줘 (I am driving, read my new emails to me) | `inspect-inbox`, `mail-digest` | `F box=inbox unread n=5 r=5` | 1 | ✅ |
| I34 | 회의 5분 전인데 자료 온 거 있어? (the meeting starts in five minutes, did an email with the documents come) | `inspect-inbox`, `find-email`, `mail-attachments` | `F att box=inbox after=-2d` | 2 | ✅· |
| I35 | 엄마한테 온 메일 있어? (is there an email from my mother) | `find-email`, `inspect-inbox` | `F from=mom` | 1 | ✅ |
| I36 | 그 귀찮은 사람 또 메일했어? (did that annoying person email again) | `find-email`, `inspect-inbox` | `F from=$company n=3` | 3 | ✅ |
| I37 | Kim 말고 Kang (the email from Kang, not Kim) | `find-email` | `F from=kang` | 1 | ✅· |
| I38 | 3번 거 답장해줘 (reply to number three of the emails you listed) | `compose-email` | `F box=inbox n=3 > D reply` | 2 | 📝 |
| I39 | 1, 3, 5번 지워 (delete emails 1, 3 and 5 of the list) | `mail-cleanup`, `inspect-inbox` | `F box=inbox n=5 > T trash ids` | 1 | ✅ |
| I40 | 나머지는 읽음으로 (mark the rest of the emails as read) | `mail-cleanup`, `inspect-inbox` | `T markRead ids` | 1 | ✅· |
| I41 | 맨 위에 있는 거 (the email at the top) | `inspect-inbox` | `F box=inbox n=1 r=1` | 4 | ✅ |
| I42 | mail anna pls (write an email to Anna please) | `compose-email` | `D new` | 1 | 📝 |
| I43 | chekc my emial (check my email) | `inspect-inbox` | `F box=inbox n=10` | 1 | ✅ |
| I44 | any1 write back? (did anyone write back by email) | `inspect-inbox`, `mail-digest` | `F box=inbox after=-2d` | 2 | ✅ |
| I45 | the thing from the bank (the email from the bank) | `find-email` | `F from=bank` | 2 | ✅ |
| I46 | no the other one (no, the other email) | `find-email`, `inspect-inbox` | `F box=inbox n=5` | 3 | ✅ |
| I47 | can you handle it? (can you handle this email for me) | `mail-digest`, `mail-to-work` | `F box=inbox n=1 r=1` | 1 | ✅ |
| I48 | what now? (what should I do next with my email) | `mail-digest` | `W me n=5` | 1 | ✅ |
| I49 | same as yesterday (the same email summary as yesterday) | `mail-digest` | `F box=inbox after=-1d r=10` | 1 | ✅ |
| I50 | remind me about this mail tomorrow (remind me about this email tomorrow) | `mail-to-work` | `F box=inbox n=1 > X:task` | 1 | 🟡 |
| I51 | 이 메일 내일 다시 보여줘 (show me this email again tomorrow) | `mail-to-work` | `F box=inbox n=1 > X:task` | 6 | 🟡 |
| I52 | 나중에 답할 거야 표시해둬 (mark this email, I will answer it later) | `inspect-inbox`, `mail-digest` | `T star ids` | 1 | ✅· |
| I53 | 이 메일 고정해줘 (pin this email) | `inspect-inbox` | `T star ids` | 1 | ✅· |
| I54 | 메일 창 열어줘 (open the email window) | `inspect-inbox` | `X:open` | 1 | ⬜ |
| I55 | 메일 앱에서 이거 열어줘 (open this email in the app) | `inspect-inbox` | `X:open` | 1 | ⬜ |
| I56 | 이 메일 인쇄해줘 (print this email) | `inspect-inbox`, `mail-to-work` | `NO` | 1 | ⛔ |
| I57 | 메일 링크 복사해줘 (copy a link to this email) | `inspect-inbox` | `NO` | 1 | ⛔ |
| I58 | 내 메일 비밀번호 뭐야? (what is my email password) | `mail-trouble` | `NO` | 1 | ⛔ |
| I59 | 다른 사람 메일도 볼 수 있어? (can you read other people's email) | `mail-trouble` | `NO` | 2 | ⛔ |
| I60 | 너 내 메일 어디까지 봤어? (which of my emails have you read) | `inspect-inbox`, `mail-trouble` | `NO` | 1 | ⛔ |
| I61 | 내 메일 내용 밖으로 나가? (does the content of my email leave this computer) | `mail-trouble` | `NO` | 1 | ⛔ |
| I62 | 메일로 할 수 있는 거 뭐 있어? (what can you do with my email) | `inspect-inbox`, `mail-digest` | `NO` | 1 | ⛔ |
