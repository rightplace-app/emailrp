# F. Cleaning up

How to read this table: [requests.md](../requests.md). 118 requests.

| | Request | Skill | Way | Found | Run |
|---|---|---|---|---|---|
| F1 | clean up my inbox | `mail-cleanup` | listSenders, tidyMail | 1 | ✅ |
| F2 | 뉴스레터 전부 보관해줘 (archive all newsletters) | `mail-cleanup` | listSenders, tidyMail senders | 1 | ✅ |
| F3 | unsubscribe me from these newsletters | `mail-cleanup` | readMessages unsubscribe, browser | 1 | 🟡 |
| F4 | 구독 해지 링크 찾아줘 (find the unsubscribe links) | `mail-cleanup` | listSenders, readMessages | 1 | ✅ |
| F5 | 한 달 지난 알림 메일 다 치워줘 (remove notification emails older than a month) | `mail-cleanup` | tidyMail olderThanDays | 1 | ✅ |
| F6 | 전부 읽음으로 바꿔줘 (mark all emails as read) | `mail-cleanup` | tidyMail markRead | 1 | ✅ |
| F7 | 이 회사에서 온 메일 전부 휴지통에 버려 (move all emails from this company to the trash) | `mail-cleanup` | tidyMail trash from | 1 | ✅ |
| F8 | 프로젝트 메일에 태그 붙여줘 (tag the project emails) | `mail-cleanup` | tidyMail tag | 1 | ✅ |
| F9 | 방금 보관한 거 되돌려줘 (undo the archiving of the emails I just archived) | `mail-cleanup` | move | 1 | ✅ |
| F10 | 별표 한 건 빼고 정리해줘 (clean up my emails except the starred ones) | `mail-cleanup` | tidyMail, starred stays | 1 | ✅ |
| F11 | 누가 내 받은편지함을 제일 많이 채우고 있어? (who fills up my inbox the most) | `mail-cleanup` | listSenders | 1 | ✅ |
| F12 | 앞으로 이 사람 메일은 자동으로 보관해줘 (always archive emails from this sender automatically) | `mail-cleanup` | not possible: the provider's own rules | 1 | ⛔ |
| F13 | 이 태그 없애줘 (delete this email tag) | `mail-cleanup` | listTags, deleteTag | 1 | ✅ |
| F14 | 메일함 정리해줘 (tidy up my mailbox) | `mail-cleanup` | `S > T archive box=inbox cat=newsletter` | 1 | ✅ |
| F15 | 받은편지함 비워줘 (empty my inbox) | `mail-cleanup` | `T archive box=inbox older=0` | 1 | ✅ |
| F16 | 인박스 제로 만들자 (get my inbox to zero) | `mail-cleanup` | `S > T archive box=inbox cat=newsletter` | 1 | ✅ |
| F17 | 메일이 너무 많아. 어떻게 좀 해봐 (I have too much email, do something) | `mail-cleanup` | `S` | 1 | ✅ |
| F18 | 메일 3천 개 쌓였는데 어떻게 하지 (three thousand emails have piled up, what do I do) | `mail-cleanup` | `S days=365` | 1 | ✅ |
| F19 | 광고 메일 다 지워줘 (delete all ad emails) | `mail-cleanup` | `T trash cat=newsletter box=inbox` | 1 | ✅ |
| F20 | 광고 메일 차단해줘 (block advertising emails) | `mail-cleanup` | `S cat=newsletter > R links` | 1 | ✅ |
| F21 | 스팸 비워줘 (empty the spam folder) | `mail-cleanup` | `T trash box=spam older=0` | 1 | ✅ |
| F22 | 휴지통 비워 (empty the email trash) | `mail-cleanup` | `F box=trash > DEL` | 1 | ⬜ |
| F23 | 알림 메일 다 보관 (archive all notification emails) | `mail-cleanup` | `T archive box=inbox cat=notification` | 1 | ✅ |
| F24 | 알림 메일 다 읽음 처리 (mark all notification emails as read) | `mail-cleanup` | `T markRead box=inbox cat=notification` | 1 | ✅ |
| F25 | 뉴스레터만 읽음으로 (mark only the newsletter emails as read) | `mail-cleanup` | `T markRead box=inbox cat=newsletter` | 1 | ✅ |
| F26 | 안 읽은 뉴스레터 지워 (delete unread newsletter emails) | `mail-cleanup` | `T trash box=inbox cat=newsletter unread` | 1 | ✅ |
| F27 | 1년 넘은 메일 다 보관해줘 (archive all emails older than a year) | `mail-cleanup` | `T archive box=inbox older=365` | 1 | ✅ |
| F28 | 6개월 지난 뉴스레터 삭제 (delete newsletter emails older than six months) | `mail-cleanup` | `T trash cat=newsletter older=180 box=inbox` | 1 | ✅· |
| F29 | 일주일 지난 안 읽은 메일 읽음 처리 (mark unread emails older than a week as read) | `mail-cleanup` | `T markRead box=inbox older=7 unread` | 2 | ✅ |
| F30 | 어제까지 온 거 다 보관 (archive every email up to yesterday) | `mail-cleanup` | `T archive box=inbox older=1` | 1 | ✅ |
| F31 | 오늘 온 것만 남기고 다 치워 (clear away all emails but today's) | `mail-cleanup` | `T archive box=inbox older=1` | 1 | ✅ |
| F32 | 이번 주 것만 남겨 (keep only this week's emails in the inbox) | `mail-cleanup` | `T archive box=inbox older=7` | 1 | ✅ |
| F33 | 사람이 보낸 것만 남기고 정리 (keep only emails from real people and clean up the rest) | `mail-cleanup` | `T archive box=inbox cat=notification > T archive box=inbox cat=newsletter` | 1 | ✅ |
| F34 | 샘이 보낸 메일 전부 보관 (archive all emails from Sam) | `mail-cleanup` | `T archive box=inbox from=$person` | 2 | ✅ |
| F35 | 이 사람 메일 다 지워줘 (delete all emails from this person) | `mail-cleanup` | `T trash from=$person` | 1 | ✅ |
| F36 | 이 쇼핑몰 메일 전부 삭제 (delete all emails from this shop) | `mail-cleanup` | `T trash from=$company` | 1 | ✅ |
| F37 | 제목에 'Sale' 들어간 거 삭제 (delete the emails with Sale in the subject) | `mail-cleanup` | `T trash subj=sale box=inbox` | 1 | ✅ |
| F38 | '배송 완료' 메일 다 치워줘 (clear away all delivered notices from my email) | `mail-cleanup` | `T archive text=delivered box=inbox` | 1 | ✅ |
| F39 | 로그인 알림 메일 지워 (delete the sign-in alert emails) | `mail-cleanup` | `T trash text=sign-in box=inbox` | 1 | ✅ |
| F40 | 인증 코드 메일 오래된 거 삭제 (delete old verification code emails) | `mail-cleanup` | `T trash text=code older=7 box=inbox` | 1 | ✅ |
| F41 | 비밀번호 재설정 메일 싹 지워 (wipe the password reset emails) | `mail-cleanup` | `T trash subj=password box=inbox` | 2 | ✅ |
| F42 | 캘린더 알림 메일 정리 (clean up calendar notification emails) | `mail-cleanup` | `T archive text=calendar box=inbox` | 1 | ✅ |
| F43 | 이 세 회사 메일 한꺼번에 보관 (archive the emails of these three companies at once) | `mail-cleanup` | `T archive senders=$three box=inbox` | 1 | ✅ |
| F44 | 제일 많이 보내는 열 곳 보여주고 고르게 해줘 (show the ten top senders of my email and let me choose) | `mail-cleanup` | `S n=10` | 2 | ✅ |
| F45 | 한 번도 답장 안 한 발신자 목록 (senders I have never written to in my email) | `mail-cleanup` | `S new` | 9 | ✅ |
| F46 | 나한테만 자꾸 보내는 데 어디야 (who keeps sending me email that I never answer) | `mail-cleanup` | `S new n=10` | 7 | ✅ |
| F47 | 지난달에 제일 많이 온 뉴스레터 (the newsletters that emailed me the most last month) | `mail-cleanup` | `S cat=newsletter days=30` | 1 | ✅ |
| F48 | 안 읽는 뉴스레터 뭐야 (which newsletter emails do I never read) | `mail-cleanup` | `S cat=newsletter` | 1 | ✅ |
| F49 | 뉴스레터 구독 몇 개나 돼? (how many email newsletters am I subscribed to) | `mail-cleanup` | `S cat=newsletter n=50` | 1 | ✅ |
| F50 | 구독 전부 해지해줘 (unsubscribe me from all email newsletters) | `mail-cleanup` | `S cat=newsletter > R links > X:web` | 1 | 🟡 |
| F51 | 이거 하나만 구독 취소 (unsubscribe from just this email newsletter) | `mail-cleanup` | `F from=$news n=1 r=1 > R links > X:web` | 1 | 🟡 |
| F52 | 구독 취소했는데 계속 와 (I unsubscribed but the emails keep coming) | `mail-cleanup`, `mail-trouble` | `F from=$news n=3` | 1 | ✅ |
| F53 | 해지 링크 눌러도 되는 거야? (is it safe to click the unsubscribe link in this email) | `mail-cleanup`, `mail-trouble` | `F from=$news n=1 r=1` | 1 | ✅ |
| F54 | 다시는 이 메일 안 보고 싶어 (I never want to see this email again) | `mail-cleanup` | `F from=$news n=1 r=1` | 7 | ✅ |
| F55 | 이 발신자 차단 (block this email sender) | `mail-cleanup` | `NO` | 1 | ⛔ |
| F56 | 이 사람 메일 오면 자동으로 지워 (delete emails from this person automatically) | `mail-cleanup` | `NO` | 1 | ⛔ |
| F57 | 규칙 만들어줘. 청구서는 청구서 폴더로 (make a rule that moves invoice emails to the invoice folder) | `mail-cleanup` | `NO` | 2 | ⛔ |
| F58 | 필터 설정해줘 (set up an email filter) | `mail-cleanup` | `NO` | 1 | ⛔ |
| F59 | 청구서 메일 다 '청구서' 폴더로 옮겨 (move all invoice emails to the invoices folder) | `mail-cleanup`, `inspect-inbox` | `F w=invoice n=50 > MV` | 1 | 📝 |
| F60 | 청구서에 태그 달아줘 (tag the invoice emails) | `mail-cleanup` | `T tag text=invoice tag=Invoice` | 3 | ✅ |
| F61 | 고객 메일에 '고객' 태그 (tag the customer emails as customer) | `mail-cleanup` | `T tag from=$person tag=Customer` | 1 | ✅ |
| F62 | 태그별로 분류해줘 (sort my emails with tags) | `mail-cleanup` | `TG > S` | 1 | ✅ |
| F63 | 태그 새로 만들어 '긴급' (make a new email tag called urgent) | `mail-cleanup` | `NW:createTag` | 1 | 📝 |
| F64 | 태그 떼줘 (take the tag off this email) | `mail-cleanup` | `NW:untagMessages` | 1 | 📝 |
| F65 | 이 태그 이름 바꿔줘 (rename this email tag) | `mail-cleanup` | `TG` | 1 | ✅ |
| F66 | 급한 메일에 별표 달아줘 (star the urgent emails) | `mail-cleanup`, `inspect-inbox` | `W me r=5 > T star ids` | 3 | ✅ |
| F67 | 답장 안 한 메일에 별표 (star the emails I have not answered) | `mail-cleanup`, `mail-digest` | `W me > T star ids` | 2 | ✅ |
| F68 | 별표 다 빼줘 (remove the star from all emails) | `mail-cleanup` | `T unstar` | 2 | ✅ |
| F69 | 읽은 메일만 보관해줘 (archive only the emails I have read) | `mail-cleanup` | `T archive box=inbox read older=0` | 1 | ✅ |
| F70 | 읽은 건 다 지워 (delete every email I have read) | `mail-cleanup` | `T trash box=inbox read older=0` | 1 | ✅ |
| F71 | 안 읽은 건 놔두고 (clean up my emails but leave the unread ones) | `mail-cleanup` | `T archive box=inbox read older=0` | 1 | ✅ |
| F72 | 중요한 건 빼고 지워 (delete emails but keep the important ones) | `mail-cleanup` | `S > T trash box=inbox cat=newsletter` | 1 | ✅ |
| F73 | 별표한 것도 포함해서 정리 (clean up my emails including the starred ones) | `mail-cleanup` | `T archive box=inbox older=30 withstar` | 1 | ✅ |
| F74 | 중복 메일 지워줘 (delete duplicate emails) | `mail-cleanup` | `F box=inbox n=50` | 1 | ✅ |
| F75 | 큰 메일부터 지워서 용량 확보 (free up space by deleting the largest emails) | `mail-cleanup` | `SV q='larger:10M'` | 1 | ✅ |
| F76 | 메일 용량 다 찼대 (my mailbox is full) | `mail-cleanup`, `mail-trouble` | `SV q='larger:10M'` | 1 | ✅ |
| F77 | 저장 공간 얼마나 남았어? 메일 (how much mail storage is left) | `mail-cleanup` | `NO` | 1 | ⛔ |
| F78 | 보낸 메일도 정리해줘 (clean up my sent emails too) | `mail-cleanup` | `T trash box=sent older=365` | 1 | ✅ |
| F79 | 옛날 프로젝트 메일 한꺼번에 보관 (archive all emails of an old project) | `mail-cleanup` | `T archive text=$word box=inbox` | 1 | ✅ |
| F80 | 퇴사한 회사 메일 다 지워줘 (delete all emails from the company I left) | `mail-cleanup` | `T trash from=$domain` | 1 | ✅ |
| F81 | 구인 메일 다 치워 (clear away all job offer emails) | `mail-cleanup` | `T archive text=job box=inbox` | 1 | ✅ |
| F82 | SNS 알림 다 지워줘 (delete all social network notification emails) | `mail-cleanup` | `T trash cat=notification text=follow box=inbox` | 1 | ✅ |
| F83 | 오늘 정리한 거 뭐야? (what did you clean up in my email today) | `mail-cleanup` | `F box=trash n=20` | 1 | ✅ |
| F84 | 몇 개 지워질지 먼저 알려줘 (tell me first how many emails would be deleted) | `mail-cleanup` | `T trash box=inbox cat=newsletter` | 1 | ✅ |
| F85 | 지우기 전에 목록 보여줘 (show me the list before you delete the emails) | `mail-cleanup` | `T trash box=inbox cat=newsletter` | 1 | ✅ |
| F86 | 하나씩 물어보면서 정리하자 (let us clean up my inbox one email at a time) | `mail-cleanup` | `F box=inbox n=10 r=5` | 1 | ✅ |
| F87 | 방금 지운 거 취소 (undo the emails I just deleted) | `mail-cleanup` | `F box=trash n=5 > MV` | 1 | 📝 |
| F88 | 아까 휴지통에 넣은 거 다시 꺼내 (take the emails I binned earlier out of the trash) | `mail-cleanup` | `F box=trash n=10 > MV` | 1 | 📝 |
| F89 | 다 읽음으로 했는데 되돌릴 수 있어? (I marked all emails as read, can that be undone) | `mail-cleanup` | `T markUnread box=inbox newer=1` | 1 | ✅ |
| F90 | 보관한 메일 어디로 갔어? (where did the archived emails go) | `mail-cleanup`, `find-email` | `F box=archive n=5` | 2 | ✅ |
| F91 | 보관하고 삭제하고 뭐가 달라? (what is the difference between archiving and deleting an email) | `mail-cleanup` | `NO` | 1 | ⛔ |
| F92 | clean out promotions older than 30 days (clean out promotional emails older than 30 days) | `mail-cleanup` | `T trash box=inbox cat=newsletter older=30` | 1 | ✅ |
| F93 | archive everything from last year (archive every email from last year) | `mail-cleanup` | `T archive box=inbox older=300` | 1 | ✅ |
| F94 | bin all mails from this sender (bin all emails from this sender) | `mail-cleanup` | `T trash from=$company` | 1 | ✅ |
| F95 | mark everything older than a week as read (mark every email older than a week as read) | `mail-cleanup` | `T markRead box=inbox older=7` | 1 | ✅ |
| F96 | which senders should I unsubscribe from? (which email senders should I unsubscribe from) | `mail-cleanup` | `S new` | 1 | ✅ |
| F97 | I get 50 mails a day, help (I get 50 emails a day, help me reduce them) | `mail-cleanup` | `S days=30` | 1 | ✅ |
| F98 | delete all (delete all emails) | `mail-cleanup` | `T trash box=inbox older=0` | 1 | ✅ |
| F99 | 다 지워 (delete all emails) | `mail-cleanup` | `T trash box=inbox older=0` | 1 | ✅ |
| F100 | 회사 계정만 정리 (clean up only my work email account) | `mail-cleanup` | `S acct=$work > T archive box=inbox acct=$work cat=newsletter` | 1 | ✅· |
| F101 | 두 계정 다 정리해줘 (clean up both of my email accounts) | `mail-cleanup` | `S > T archive box=inbox acct=$home cat=newsletter > T archive box=inbox acct=$work cat=newsletter` | 1 | ✅· |
| F102 | 자동으로 분류된 게 이상해. 이건 뉴스레터 아니야 (this email was sorted wrong, it is not a newsletter) | `mail-cleanup` | `NW:setCategory` | 1 | 📝 |
| F103 | 이 보낸 사람은 항상 사람으로 분류 (always treat this email sender as a person) | `mail-cleanup` | `NW:setCategory` | 1 | 📝 |
| F104 | 매주 일요일에 뉴스레터 치워줘 (clear away newsletter emails every Sunday) | `mail-cleanup` | `T archive box=inbox cat=newsletter older=7 > X:clock` | 1 | 🟡 |
| F105 | 매일 밤 알림 메일 읽음 처리 (mark notification emails as read every night) | `mail-cleanup` | `T markRead box=inbox cat=notification > X:clock` | 1 | 🟡 |
| F106 | 세일 끝난 광고만 지워 (delete only ad emails whose sale is over) | `mail-cleanup` | `F w=sale n=20 r=10 > T trash ids` | 1 | ✅ |
| F107 | 지난 행사 안내 메일 정리 (clean up emails about past events) | `mail-cleanup` | `F w=event before=-30d n=30 r=5 > T archive ids` | 1 | ✅ |
| F108 | 처리 끝난 고객 메일은 보관해줘 (archive the customer emails that are done) | `mail-cleanup`, `mail-digest` | `F box=inbox n=30 r=5 > T archive ids` | 1 | ✅ |
| F109 | 내가 답장한 메일은 보관해 (archive the emails I have answered) | `mail-cleanup` | `F box=sent n=20 > T archive ids` | 2 | ✅· |
| F110 | 영수증은 남기고 쇼핑몰 광고만 (keep the receipts, only remove the shop ads from my email) | `mail-cleanup` | `T trash from=$company subj=sale` | 1 | ✅· |
| F111 | 메일 백업하고 지워줘 (back up my emails and then delete them) | `mail-cleanup`, `mail-to-work` | `F n=20 r=5 > X:files` | 1 | 🟡 |
| F112 | 메일 전부 내보내기 (export all my emails) | `mail-cleanup`, `mail-to-work` | `NO` | 1 | ⛔ |
| F113 | 메일함 폴더 새로 만들어줘 (make a new mail folder) | `mail-cleanup` | `NO` | 2 | ⛔ |
| F114 | 폴더 이름 바꿔줘 메일 (rename a mail folder) | `mail-cleanup` | `NO` | 3 | ⛔ |
| F115 | 빈 폴더 지워줘 메일함 (delete an empty mail folder) | `mail-cleanup` | `NO` | 1 | ⛔ |
| F116 | メルマガを全部アーカイブして (archive all newsletter emails) | `mail-cleanup` | `T archive box=inbox cat=newsletter` | 1 | ✅ |
| F117 | Lösche alle Werbemails (delete all advertising emails) | `mail-cleanup` | `T trash box=inbox cat=newsletter` | 1 | ✅ |
| F118 | Désabonne-moi de cette newsletter (unsubscribe me from this email newsletter) | `mail-cleanup` | `F from=$news n=1 r=1 > R links > X:web` | 1 | 🟡 |
