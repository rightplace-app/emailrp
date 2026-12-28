# A. New mail

How to read this table: [requests.md](../requests.md). 110 requests.

| | Request | Skill | Way | Found | Run |
|---|---|---|---|---|---|
| A1 | 방금 온 인증 코드 알려줘 (get the verification code that just arrived by email) | `inspect-inbox` | findNewMail | 1 | ✅ |
| A2 | get me the verification code Acme just emailed | `inspect-inbox` | findNewMail from | 1 | ✅ |
| A3 | 코드 요청했으니까 올 때까지 기다렸다가 알려줘 (I requested a code, wait until the email comes and tell me the code) | `inspect-inbox` | findNewMail waitSeconds | 1 | ✅ |
| A4 | 가입 확인 메일에 있는 링크 열어줘 (open the confirmation link in the sign-up email) | `inspect-inbox` | findNewMail, newestBody.links, browser | 1 | 🟡 |
| A5 | any new emails? | `inspect-inbox` | findMail inbox unread | 1 | ✅ |
| A6 | 오늘 온 메일 보여줘 (show today's emails) | `inspect-inbox` | findMail inbox after | 1 | ✅ |
| A7 | 안 읽은 메일 몇 개야 (how many unread emails do I have) | `inspect-inbox` | listMailboxes unseenCount, findMail unread | 1 | ✅ |
| A8 | 제일 최근 메일 열어봐 (open the most recent email) | `inspect-inbox` | findMail inbox limit 1, readMessages | 1 | ✅ |
| A9 | 이 메일 읽음으로 표시해줘 (mark this email as read) | `inspect-inbox` | tidyMail markRead messageIds | 1 | ✅ |
| A10 | 이 메일에 별표 달아줘 (star this email) | `inspect-inbox` | tidyMail star messageIds | 1 | ✅ |
| A11 | 이 메일을 다른 폴더로 옮겨줘 (move this email to another folder) | `inspect-inbox` | move | 1 | ✅ |
| A12 | 회사 계정에 온 메일만 보여줘 (show only the emails in my work account) | `inspect-inbox` | findMail inbox accountId | 1 | ✅ |
| A13 | 인증번호 왔어? (has the verification code arrived by email) | `inspect-inbox` | `N text=code` | 1 | ✅ |
| A14 | 로그인 코드 좀 (give me the login code from my email) | `inspect-inbox` | `N text=code` | 1 | ✅ |
| A15 | 6자리 숫자 온 거 뭐야 (what is the six digit code that came by email) | `inspect-inbox` | `N` | 1 | ✅ |
| A16 | 비밀번호 재설정 메일 왔는지 봐줘 (check whether the password reset email came) | `inspect-inbox` | `N subject=password` | 3 | ✅· |
| A17 | 비번 재설정 링크 줘 (give me the password reset link from the email) | `inspect-inbox` | `N subject=password > R links` | 3 | ✅· |
| A18 | 코드가 두 개 왔는데 어느 게 맞아? (two code emails came, which one is the current one) | `inspect-inbox` | `N limit=5` | 1 | ✅ |
| A19 | 코드 만료됐대. 새로 온 거로 다시 줘 (the code expired, give me the newer one from my email) | `inspect-inbox` | `N h=0.2` | 1 | ✅· |
| A20 | get me the 2FA code from my email | `inspect-inbox` | `N text=code` | 1 | ✅ |
| A21 | what's the one-time password they just sent? | `inspect-inbox` | `N text=code` | 2 | ✅ |
| A22 | grab the magic link from my inbox | `inspect-inbox` | `N > R links` | 1 | ✅ |
| A23 | wait for the sign-in email and open the link | `inspect-inbox` | `N wait=5 h=0.1 > X:web` | 1 | 🟡· |
| A24 | 코드 메일이 안 오면 1분만 더 기다려봐 (if the code email has not come wait one more minute) | `inspect-inbox` | `N wait=5 h=0.1` | 1 | ✅· |
| A25 | 스팸함에 코드 메일 들어갔나 봐줘 (check whether the code email went to spam) | `inspect-inbox`, `find-email`, `mail-trouble` | `N > F box=spam after=-1d` | 1 | ✅ |
| A26 | 회사 메일로 온 코드 알려줘 (tell me the code that came to my work email) | `inspect-inbox` | `N acct=$work` | 1 | ✅ |
| A27 | 방금 온 메일 읽어줘 (read me the email that just arrived) | `inspect-inbox` | `N` | 1 | ✅ |
| A28 | 지금 막 뭐 왔는데 뭐야? (something just arrived in my mail, what is it) | `inspect-inbox` | `N h=1` | 2 | ✅ |
| A29 | 띵 소리 났는데 무슨 메일이야 (I heard a ding, what email came in) | `inspect-inbox` | `N h=1` | 3 | ✅ |
| A30 | 누구한테서 온 거야 방금 거 (who is the email that just came from) | `inspect-inbox` | `N h=1` | 1 | ✅ |
| A31 | 새 메일 왔나 확인 (check for new email) | `inspect-inbox` | `F box=inbox unread n=10` | 1 | ✅ |
| A32 | 메일함 새로고침해줘 (refresh my inbox) | `inspect-inbox` | `SY > F box=inbox n=5` | 1 | ✅ |
| A33 | 메일 좀 받아와 (fetch my new mail) | `inspect-inbox` | `SY` | 1 | ✅ |
| A34 | refresh my mail | `inspect-inbox` | `SY` | 1 | ✅ |
| A35 | check my email | `inspect-inbox` | `F box=inbox n=10` | 1 | ✅ |
| A36 | what's in my inbox? | `inspect-inbox` | `F box=inbox n=20` | 1 | ✅ |
| A37 | 받은편지함 보여줘 (show my inbox) | `inspect-inbox` | `F box=inbox n=20` | 1 | ✅ |
| A38 | 받은 메일 열 개만 보여줘 (show just ten emails from my inbox) | `inspect-inbox` | `F box=inbox n=10` | 2 | ✅ |
| A39 | 최근 메일 다섯 개 제목만 (only the subjects of the five latest emails) | `inspect-inbox` | `F box=inbox n=5` | 2 | ✅ |
| A40 | show me the last 3 emails | `inspect-inbox` | `F box=inbox n=3 r=3` | 2 | ✅ |
| A41 | 최근 메일 세 개 읽어줘 (read me the three latest emails) | `inspect-inbox` | `F box=inbox n=3 r=3` | 1 | ✅ |
| A42 | 두 번째 메일 열어줘 (open the second email in the list) | `inspect-inbox` | `F box=inbox n=2 > R n=1` | 1 | ✅ |
| A43 | 그 다음 메일 (the next email please) | `inspect-inbox` | `F box=inbox n=3 > R n=1` | 1 | ✅ |
| A44 | 이전 메일로 가줘 (go to the previous email) | `inspect-inbox` | `F box=inbox n=5 > R n=1` | 1 | ✅ |
| A45 | 다음 페이지 메일 보여줘 (show the next page of my inbox) | `inspect-inbox` | `F box=inbox n=20 before=-2d` | 1 | ✅ |
| A46 | 안 읽은 메일만 보여줘 (show only unread emails) | `inspect-inbox` | `F box=inbox unread` | 1 | ✅ |
| A47 | 안 읽은 것 중에 사람이 보낸 것만 (unread emails that were sent by a real person) | `inspect-inbox`, `mail-digest` | `F box=inbox unread n=50` | 2 | ✅ |
| A48 | 오늘 안 읽은 메일 (today's unread emails) | `inspect-inbox` | `F box=inbox unread after=-1d` | 1 | ✅ |
| A49 | 어제 온 메일 보여줘 (show yesterday's emails) | `inspect-inbox`, `find-email` | `F box=inbox after=-2d before=-1d` | 1 | ✅ |
| A50 | 오늘 아침에 온 메일 (emails that came this morning) | `inspect-inbox` | `F box=inbox after=-1d` | 2 | ✅ |
| A51 | 지난 한 시간 동안 온 메일 있어? (any email in the last hour) | `inspect-inbox` | `N h=1` | 2 | ✅ |
| A52 | 점심 먹는 동안 온 메일 (emails that came while I was at lunch) | `inspect-inbox` | `F box=inbox after=-1d` | 3 | ✅ |
| A53 | 어젯밤에 온 메일 뭐 있어 (what emails came last night) | `inspect-inbox` | `F box=inbox after=-1d` | 1 | ✅ |
| A54 | 주말에 온 메일 보여줘 (show the emails that came over the weekend) | `inspect-inbox`, `find-email` | `F box=inbox after=-3d before=-1d` | 1 | ✅ |
| A55 | 이번 주에 온 메일 몇 통이야? (how many emails came this week) | `inspect-inbox` | `F box=inbox after=-7d n=50` | 1 | ✅ |
| A56 | how many emails did I get today? | `inspect-inbox` | `F box=inbox after=-1d n=50` | 2 | ✅ |
| A57 | 메일함에 메일이 총 몇 개야 (how many emails are in my mailbox in total) | `inspect-inbox` | `MB` | 1 | ✅ |
| A58 | 폴더별로 안 읽은 메일 수 알려줘 (unread email count per folder) | `inspect-inbox` | `MB` | 1 | ✅ |
| A59 | 내 메일 폴더 뭐 뭐 있어? (what mail folders do I have) | `inspect-inbox` | `MB` | 1 | ✅ |
| A60 | 보낸편지함 보여줘 (show my sent mail) | `inspect-inbox`, `find-email` | `F box=sent n=20` | 1 | ✅ |
| A61 | 스팸함 보여줘 (show my spam folder) | `inspect-inbox`, `find-email` | `F box=spam` | 2 | ✅ |
| A62 | 휴지통 보여줘 (show my mail trash) | `inspect-inbox`, `find-email` | `F box=trash` | 2 | ✅ |
| A63 | 임시보관함 열어줘 (open my email drafts folder) | `inspect-inbox`, `compose-email` | `DR` | 1 | ✅ |
| A64 | 개인 메일이랑 회사 메일 따로 보여줘 (show my personal email and my work email separately) | `inspect-inbox` | `F box=inbox acct=$home > F box=inbox acct=$work` | 1 | ✅ |
| A65 | 지메일에 온 것만 (only the emails that came to my Gmail account) | `inspect-inbox` | `F box=inbox acct=$home` | 2 | ✅ |
| A66 | 어느 계정으로 온 메일이야? (which of my accounts did this email come to) | `inspect-inbox` | `F box=inbox n=1 > AC` | 2 | ✅ |
| A67 | 이 메일 언제 온 거야? (when did this email arrive) | `inspect-inbox` | `F box=inbox n=1` | 2 | ✅ |
| A68 | 이 메일 나한테만 온 거야? (was this email sent only to me) | `inspect-inbox` | `F box=inbox n=1 > R` | 3 | ✅ |
| A69 | 참조에 누구 있어? (who is in cc of this email) | `inspect-inbox` | `F box=inbox n=1 > R` | 3 | ✅ |
| A70 | 이 메일 원문 그대로 보여줘 (show the full text of this email as it is) | `inspect-inbox` | `F box=inbox n=1 > R quoted` | 1 | ✅ |
| A71 | 메일 안에 링크 뭐뭐 있어? (what links are in this email) | `inspect-inbox` | `F box=inbox n=1 > R links` | 1 | ✅ |
| A72 | 이 메일에 있는 버튼 주소 알려줘 (give me the address behind the button in this email) | `inspect-inbox` | `F box=inbox n=1 > R links` | 3 | ✅ |
| A73 | 메일이 잘려서 보여. 끝까지 읽어줘 (the email is cut off, read it to the end) | `inspect-inbox` | `F box=inbox n=1 > R chars=20000` | 1 | ✅ |
| A74 | 이 메일 소리내 읽을 수 있게 본문만 줘 (give me only the body of this email) | `inspect-inbox` | `F box=inbox n=1 > R` | 1 | ✅ |
| A75 | mark this as unread, I'll read it later | `inspect-inbox` | `T markUnread ids` | 3 | ✅· |
| A76 | 읽지 않음으로 다시 돌려놔 (mark this email as unread again) | `inspect-inbox` | `T markUnread ids` | 1 | ✅· |
| A77 | 별표 빼줘 (remove the star from this email) | `inspect-inbox` | `T unstar ids` | 3 | ✅· |
| A78 | 중요 표시해줘 (flag this email as important) | `inspect-inbox` | `T star ids` | 2 | ✅· |
| A79 | star the last email from Anna | `inspect-inbox`, `find-email` | `F from=$person n=1 > T star ids` | 1 | ✅ |
| A80 | 오늘 온 메일 다 읽음 처리 (mark all of today's emails as read) | `inspect-inbox`, `mail-cleanup` | `T markRead box=inbox newer=1` | 1 | ✅ |
| A81 | 이 메일 스팸으로 옮겨줘 (move this email to spam) | `inspect-inbox` | `MV` | 3 | 📝 |
| A82 | 스팸 아니야. 받은편지함으로 옮겨 (this is not spam, move the email to the inbox) | `inspect-inbox` | `MV` | 2 | 📝 |
| A83 | 이 메일 '계약' 폴더에 넣어줘 (put this email into the contracts folder) | `inspect-inbox` | `MB > MV` | 3 | 📝 |
| A84 | move these three to the archive | `inspect-inbox`, `mail-cleanup` | `T archive ids` | - | ✅· |
| A85 | 이 메일 지워줘 (delete this email) | `inspect-inbox`, `mail-cleanup` | `T trash ids` | 1 | ✅· |
| A86 | 이 메일 완전히 삭제해. 휴지통에도 남기지 말고 (delete this email for good, not even in the trash) | `inspect-inbox` | `DEL` | 3 | ⬜ |
| A87 | 택배 메일 왔어? (did a delivery email arrive) | `inspect-inbox`, `find-email` | `N text=delivery` | 2 | ✅ |
| A88 | 면접 결과 메일 왔나? (has the email with the interview result come) | `inspect-inbox`, `find-email` | `N text=interview` | 1 | ✅· |
| A89 | 비행기 체크인 메일 왔어? (did the flight check-in email arrive) | `inspect-inbox`, `find-email` | `N text=check-in` | 2 | ✅· |
| A90 | 결제 완료 메일 왔는지 확인해줘 (check whether the payment confirmation email came) | `inspect-inbox`, `find-email` | `N text=payment` | 1 | ✅ |
| A91 | 샘이 답장했어? (has Sam replied to me by email) | `inspect-inbox`, `find-email` | `N from=$person h=72` | 3 | ✅· |
| A92 | did Anna write back yet? | `inspect-inbox`, `find-email`, `mail-digest` | `N from=$person h=72` | 2 | ✅· |
| A93 | Anna 메일 오면 바로 알려줘 (tell me as soon as an email from Anna comes) | `inspect-inbox` | `N from=$person wait=5 h=0.1` | 1 | ✅· |
| A94 | 10분 동안 지켜보다가 메일 오면 말해줘 (watch my mail for ten minutes and tell me when one comes) | `inspect-inbox` | `N wait=5 h=0.1` | 1 | ✅· |
| A95 | 가입 환영 메일 왔어? 인증 버튼 눌러줘 (did the welcome email come, press the confirm button in it) | `inspect-inbox` | `N > R links > X:web` | 1 | 🟡 |
| A96 | 이 코드 어디 거야? (which service is this emailed code from) | `inspect-inbox` | `N text=code` | 1 | ✅ |
| A97 | 코드만 딱 줘. 다른 말 하지 말고 (give me only the code from the email, nothing else) | `inspect-inbox` | `N text=code` | 2 | ✅ |
| A98 | code? (code from my email) | `inspect-inbox` | `N text=code` | 2 | ✅ |
| A99 | 인증 메일 다시 보내달라고 했어 다시 봐 (I asked them to send the confirmation email again, look again) | `inspect-inbox` | `N h=0.3` | 1 | ✅ |
| A100 | 메일 왔다는데 어디 있어? (they say an email came, where is it) | `inspect-inbox`, `mail-trouble`, `find-email` | `N > F box=spam after=-2d` | 1 | ✅ |
| A101 | 지금 메일함에 급한 거 있어? (is there anything urgent in my inbox now) | `inspect-inbox`, `mail-digest` | `F box=inbox unread r=5` | 1 | ✅ |
| A102 | show unread from my work account | `inspect-inbox` | `F box=inbox unread acct=$work` | 1 | ✅ |
| A103 | 오늘 뉴스레터 말고 온 메일 (today's emails except newsletters) | `inspect-inbox`, `mail-digest` | `F box=inbox after=-1d n=50` | 1 | ✅ |
| A104 | 첨부파일 있는 새 메일 있어? (any new email with an attachment) | `inspect-inbox`, `find-email` | `F box=inbox att after=-3d` | 6 | ✅· |
| A105 | 별표한 메일 중에 안 읽은 거 (starred emails I have not read) | `inspect-inbox`, `find-email` | `F star unread` | 1 | ✅ |
| A106 | 신착 메일 보여줘 일본어로 온 것만 (show new emails that are written in Japanese) | `inspect-inbox`, `find-email` | `F box=inbox n=20 r=5` | 1 | ✅ |
| A107 | 新しいメールは届いていますか (are there any new emails) | `inspect-inbox` | `F box=inbox unread` | 1 | ✅ |
| A108 | Zeig mir die ungelesenen E-Mails (show me the unread emails) | `inspect-inbox` | `F box=inbox unread` | 1 | ✅ |
| A109 | ¿Tengo correos nuevos? (do I have new emails) | `inspect-inbox` | `F box=inbox unread` | 1 | ✅ |
| A110 | Quel est le code que je viens de recevoir par e-mail ? (what is the code I just received by email) | `inspect-inbox` | `N text=code` | 1 | ✅ |
