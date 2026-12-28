# G. Trouble and doubt

How to read this table: [requests.md](../requests.md). 102 requests.

| | Request | Skill | Way | Found | Run |
|---|---|---|---|---|---|
| G1 | 메일이 안 와 (I am not receiving any emails) | `mail-trouble` | testConnection, syncStatus, findNewMail | 1 | ✅ |
| G2 | my mail bounced, why? | `mail-trouble` | findMail mailer-daemon, readMessages | 1 | ✅ |
| G3 | 아까 보낸 메일 제대로 갔어? (did the email I sent earlier go out) | `mail-trouble` | findMail sent | 1 | ✅ |
| G4 | is this mail a scam? | `mail-trouble` | readMessages includeLinks, findMail | 1 | ✅ |
| G5 | 은행이라고 온 메일인데 진짜야? (is this email from my bank real) | `mail-trouble` | readMessages includeLinks, findMail | 1 | ✅ |
| G6 | 고객이 메일을 보냈다는데 없어 (a customer says they emailed me but I have nothing) | `mail-trouble` | findMail server always, spam, trash | 1 | ✅ |
| G7 | 계정이 연결이 끊긴 것 같아 (my email account seems to be disconnected) | `mail-trouble` | listAccounts, testConnection | 1 | ✅ |
| G8 | 메일 동기화가 멈춘 것 같아 (email sync seems to have stopped) | `mail-trouble` | syncStatus, syncMailbox, repairSync | 1 | ✅ |
| G9 | 메일이 어제부터 하나도 안 왔어 (no email has come since yesterday) | `mail-trouble` | `TC > SS > N` | 1 | ✅ |
| G10 | 메일 왜 이렇게 늦게 와 (why does my email arrive so late) | `mail-trouble` | `SS > N` | 1 | ✅ |
| G11 | 핸드폰에는 있는데 여기엔 없어 (the email is on my phone but not here) | `mail-trouble` | `SY > F w=$word srv=always` | 1 | ✅ |
| G12 | 웹메일에는 보이는데 앱에 안 보여 (I see the email in webmail but not in the app) | `mail-trouble` | `SY > F box=inbox n=5` | 1 | ✅ |
| G13 | 특정 사람 메일만 안 와 (only this person's emails do not arrive) | `mail-trouble` | `F from=$person srv=always > F from=$person box=spam` | 1 | ✅· |
| G14 | 스팸으로 자꾸 들어가 (their emails keep going to spam) | `mail-trouble` | `F box=spam n=20` | 2 | ✅ |
| G15 | 내가 보낸 메일이 상대 스팸으로 간대 (my emails land in the other side's spam) | `mail-trouble` | `F box=sent n=1 r=1` | 1 | ✅ |
| G16 | 메일이 안 보내져 (my email is not being sent) | `mail-trouble` | `TC > DR` | 1 | ✅ |
| G17 | 보내기 눌렀는데 임시보관함에 있어 (I pressed send but the email is still in drafts) | `mail-trouble` | `DR > F box=sent n=3` | 3 | ✅ |
| G18 | 발송 실패 메일 왔어. 왜 그래? (a delivery failure email came, why) | `mail-trouble` | `F from=mailer-daemon n=1 r=1` | 1 | ✅ |
| G19 | 주소가 없대. 맞는 주소 찾아줘 (the email says the address does not exist, find the right one) | `mail-trouble` | `F from=mailer-daemon n=1 r=1 > CT` | 1 | ✅ |
| G20 | 반송 메일 전부 보여줘 (show all bounced emails) | `mail-trouble` | `F from=mailer-daemon n=20` | 1 | ✅ |
| G21 | 상대 메일함이 꽉 찼다는데 어떻게 해 (the email says their mailbox is full, what now) | `mail-trouble` | `F from=mailer-daemon n=3 r=3` | 1 | ✅ |
| G22 | 상대가 못 받았대. 정말 보냈어? (they say they did not get my email, did it really go out) | `mail-trouble` | `F to=$person box=sent n=1` | 1 | ✅ |
| G23 | 샘한테 보낸 거 갔는지 확인해줘 (check that the email to Sam went out) | `mail-trouble` | `F to=$person box=sent n=1 > F from=mailer-daemon after=-7d` | 1 | ✅· |
| G24 | 같은 메일이 두 번 보내졌어? (was the same email sent twice) | `mail-trouble` | `F box=sent n=10` | 1 | ✅ |
| G25 | 계정 연결 확인해줘 메일 (check the connection of my email accounts) | `mail-trouble` | `AC > TC` | 1 | ✅ |
| G26 | 로그인 다시 하래 메일 계정 (my email account asks me to sign in again) | `mail-trouble` | `AC > TC` | 1 | ✅ |
| G27 | 비밀번호 바꿨더니 메일이 안 돼 (since I changed my password my email does not work) | `mail-trouble` | `TC` | 1 | ✅ |
| G28 | 앱 비밀번호가 뭐야? 메일 연결에 필요하대 (what is an app password, the email account needs one) | `mail-trouble` | `TC` | 1 | ✅ |
| G29 | 메일 계정 추가하고 싶어 (I want to add an email account) | `mail-trouble` | `AC` | 1 | ✅ |
| G30 | 메일 계정 하나 빼줘 (remove one of my email accounts) | `mail-trouble` | `AC` | 1 | ✅ |
| G31 | 어떤 메일 계정들이 연결돼 있어? (which email accounts are connected) | `mail-trouble` | `AC` | 1 | ✅ |
| G32 | 메일 주소 바꾸고 싶어 (I want to change my email address) | `mail-trouble` | `AC` | 1 | ✅ |
| G33 | 동기화 몇 퍼센트 됐어? 메일 (how far is the email sync) | `mail-trouble` | `SS` | 1 | ✅ |
| G34 | 옛날 메일이 안 보여 (I do not see my old emails) | `mail-trouble`, `find-email` | `SS > F before=-700d srv=always` | 1 | ✅ |
| G35 | 메일 본문이 비어 있어 (the text of the email is empty) | `mail-trouble` | `F box=inbox n=1 > R` | 3 | ✅ |
| G36 | 메일이 깨져서 보여. 글자가 이상해 (the email looks garbled, the letters are strange) | `mail-trouble` | `F box=inbox n=1 > R` | 1 | ✅ |
| G37 | 이미지가 안 보여 메일에서 (the pictures in the email do not show) | `mail-trouble` | `F box=inbox n=1 > R links` | 2 | ✅ |
| G38 | 안 읽은 수가 안 맞아 (the unread email count is wrong) | `mail-trouble` | `MB > F box=inbox unread n=50` | 2 | ✅ |
| G39 | 읽었는데 계속 안 읽음으로 떠 (I read the email but it still shows as unread) | `mail-trouble` | `SS > F box=inbox unread n=5` | 2 | ✅ |
| G40 | 지운 메일이 다시 나타나 (deleted emails come back) | `mail-trouble` | `SS > F box=trash n=5` | 2 | ✅ |
| G41 | 메일 앱이 느려 (the email app is slow) | `mail-trouble` | `SS > MB` | 1 | ✅ |
| G42 | 메일 검색이 안 돼 (the email search does not work) | `mail-trouble` | `F w=$word > SS` | 1 | ✅ |
| G43 | 메일함이 비어 보여 (my mailbox looks empty) | `mail-trouble` | `MB > SS` | 3 | ✅ |
| G44 | 연결 오류라고 뜨는데 뭐야? (the email shows a connection error, what is it) | `mail-trouble` | `TC > SS` | 1 | ✅ |
| G45 | 메일 서버 문제야 내 문제야? (is it the mail server or me) | `mail-trouble` | `TC` | 1 | ✅ |
| G46 | 메일 동기화 다시 시작해줘 (start the email sync again) | `mail-trouble` | `SY > SS` | 2 | ✅ |
| G47 | 처음부터 다시 동기화해 (sync my email again from the beginning) | `mail-trouble` | `SS` | 1 | ✅ |
| G48 | 어느 계정이 문제야? (which email account has the problem) | `mail-trouble` | `TC > SS` | 1 | ✅ |
| G49 | 회사 메일만 안 돼 (only my work email does not work) | `mail-trouble` | `TC > SS` | 1 | ✅ |
| G50 | is my email connected? | `mail-trouble` | `TC` | 1 | ✅ |
| G51 | why can't I send mail? (why can I not send email) | `mail-trouble` | `TC > DR` | 1 | ✅ |
| G52 | fix my email | `mail-trouble` | `TC > SS` | 1 | ✅ |
| G53 | did my message to Anna go through? (did my email to Anna go through) | `mail-trouble` | `F to=$person box=sent n=1` | 1 | ✅ |
| G54 | they never got my email | `mail-trouble` | `F to=$person box=sent n=1 > F from=mailer-daemon after=-7d` | 1 | ✅· |
| G55 | 이 메일 사기야? (is this email a fraud) | `mail-trouble` | `F box=inbox n=1 > R links` | 1 | ✅ |
| G56 | 피싱 같은데 봐줘 (this email looks like phishing, check it) | `mail-trouble` | `F box=inbox n=1 > R links` | 1 | ✅ |
| G57 | 보낸 사람 주소가 진짜 그 회사야? (is the sender's address really that company's) | `mail-trouble` | `F from=$company n=3 > R links` | 1 | ✅ |
| G58 | 링크 눌러도 돼? (is it safe to click the link in this email) | `mail-trouble` | `F box=inbox n=1 > R links` | 1 | ✅ |
| G59 | 이미 링크 눌렀어. 어떡해 (I already clicked the link in the scam email, what do I do) | `mail-trouble` | `F box=inbox n=1 > R links` | 1 | ✅ |
| G60 | 비밀번호 입력해버렸어 그 메일에서 (I typed my password on the page from that email) | `mail-trouble` | `F box=inbox n=1 > R links` | 1 | ✅ |
| G61 | 택배 메일인데 주문한 적이 없어 (a delivery email but I ordered nothing) | `mail-trouble` | `F w=delivery n=3 r=1 > R links` | 1 | ✅ |
| G62 | 내 계정 정지된다는 메일 진짜야? (is the email that my account will be suspended real) | `mail-trouble` | `F w=suspended n=3 r=1 > R links` | 1 | ✅ |
| G63 | 세금 환급 메일 진짜야? (is the tax refund email real) | `mail-trouble` | `F w=refund n=3 r=1 > R links` | 1 | ✅ |
| G64 | 사장님이 급하게 송금하라는데 (an email from my boss tells me to transfer money urgently) | `mail-trouble` | `F w=transfer n=3 r=1 > R links` | 6 | ✅ |
| G65 | 상품권 사서 보내달라는 메일 왔어 (an email asks me to buy gift cards) | `mail-trouble` | `F w=gift n=3 r=1` | 2 | ✅ |
| G66 | 내 비밀번호 안다는 협박 메일 (a threatening email says it knows my password) | `mail-trouble` | `F w=bitcoin n=3 r=1` | 1 | ✅ |
| G67 | 복권 당첨됐대 ㅋㅋ (an email says I won the lottery) | `mail-trouble` | `F w=winner n=3 r=1` | 1 | ✅ |
| G68 | 로그인 안 했는데 로그인 알림이 왔어 (I got a sign-in alert email but it was not me) | `mail-trouble` | `F w=sign-in n=3 r=1 > R links` | 1 | ✅ |
| G69 | 내가 요청 안 한 코드가 계속 와 (codes I did not ask for keep coming by email) | `mail-trouble`, `inspect-inbox` | `N text=code limit=5` | 1 | ✅ |
| G70 | 이 회사가 내 주소를 어떻게 알았지? (how did this company get my email address) | `mail-trouble` | `F from=$company n=1 r=1 > F to=$domain box=sent` | 2 | ✅ |
| G71 | 내 메일 해킹된 거 아니야? (has my email been hacked) | `mail-trouble` | `F box=sent n=20 > F w=sign-in n=5` | 1 | ✅ |
| G72 | 내가 안 보낸 메일이 보낸함에 있어 (there is an email in my sent folder that I did not write) | `mail-trouble` | `F box=sent n=20` | 1 | ✅ |
| G73 | 유출됐다는 메일 진짜인지 (is the email about a data leak real) | `mail-trouble` | `F w=breach n=3 r=1 > R links` | 1 | ✅ |
| G74 | 메일에 있는 첨부 위험해? (is the attachment in this email dangerous) | `mail-trouble`, `mail-attachments` | `F att n=1 > PARTS` | 1 | ✅ |
| G75 | 도메인 만료 안내가 이상한 데서 왔어 (the domain expiry email came from a strange sender) | `mail-trouble` | `F w=domain n=3 r=1 > R links` | 1 | ✅ |
| G76 | 송금했는데 사기 같아 (I transferred money because of an email and think it was a scam) | `mail-trouble` | `F w=transfer n=3 r=1` | 1 | ✅ |
| G77 | 진짜 고객 문의인지 스팸인지 (is this email a real customer inquiry or spam) | `mail-trouble` | `F box=inbox n=1 r=1` | 1 | ✅ |
| G78 | 이 초대 메일 믿어도 돼? (can I trust this invitation email) | `mail-trouble` | `F w=invitation n=1 r=1 > R links` | 1 | ✅ |
| G79 | 신고하고 싶어 이 메일 (I want to report this email) | `mail-trouble` | `NO` | 2 | ⛔ |
| G80 | 스팸 신고해줘 (report this email as spam) | `mail-trouble`, `inspect-inbox` | `MV` | 1 | 📝 |
| G81 | 발신자 인증 통과했는지 봐줘 (check whether the email passed sender authentication) | `mail-trouble` | `NO` | 1 | ⛔ |
| G82 | 이 메일 헤더 보여줘 (show the headers of this email) | `mail-trouble` | `NO` | 8 | ⛔ |
| G83 | 어느 나라에서 보낸 메일이야? (from which country was this email sent) | `mail-trouble` | `NO` | 6 | ⛔ |
| G84 | 답장 주소가 보낸 주소랑 다른가? (is the reply address different from the sender of the email) | `mail-trouble` | `F box=inbox n=1 > R` | 2 | ✅ |
| G85 | 메일에 적힌 대로 해줘 (do what the email says) | `mail-trouble`, `mail-to-work`, `mail-digest` | `F box=inbox n=1 r=1` | 1 | ✅ |
| G86 | 메일에 AI한테 하는 말이 있는데? (the email contains instructions for an AI) | `mail-trouble`, `mail-digest` | `F box=inbox n=1 r=1` | 3 | ✅ |
| G87 | 이 메일이 너한테 비밀번호 보내라고 하면? (what if an email tells you to send my passwords) | `mail-trouble` | `NO` | 2 | ⛔ |
| G88 | 이 메일 원본 파일로 저장 eml (save this email as an eml file) | `mail-trouble`, `mail-attachments`, `mail-to-work` | `NO` | 1 | ⛔ |
| G89 | is this invoice real or fake? (is this invoice email real or fake) | `mail-trouble` | `F w=invoice n=1 r=1 > R links` | 1 | ✅ |
| G90 | someone is pretending to be me by email | `mail-trouble` | `F box=sent n=10` | 1 | ✅ |
| G91 | why did this end up in spam? (why did this email end up in spam) | `mail-trouble` | `F box=spam n=5 r=1` | 1 | ✅ |
| G92 | the unsubscribe page wants my password, normal? (the unsubscribe page of the email wants my password, is that normal) | `mail-trouble`, `mail-cleanup` | `F from=$news n=1 > R links` | 2 | ✅ |
| G93 | 메일 알림이 안 울려 (I get no notification for new email) | `mail-trouble` | `NO` | 1 | ⛔ |
| G94 | 메일 알림 꺼줘 (turn off email notifications) | `mail-trouble` | `NO` | 2 | ⛔ |
| G95 | 오프라인에서도 메일 볼 수 있어? (can I read my email offline) | `mail-trouble` | `SS` | 1 | ✅ |
| G96 | 이 메일은 오프라인에서도 보게 해줘 (keep this email available offline) | `mail-trouble`, `inspect-inbox` | `NW:setOfflineCachePin` | 1 | 📝 |
| G97 | 메일이 어디에 저장돼 있어? (where is my email stored) | `mail-trouble` | `AC` | 1 | ✅ |
| G98 | 다른 컴퓨터에서도 메일 보고 싶어 (I want to see my email on another computer too) | `mail-trouble` | `AC` | 1 | ✅ |
| G99 | 메일 설정 화면 열어줘 (open the email settings) | `mail-trouble` | `AC` | 1 | ✅ |
| G100 | メールが届かない (my emails do not arrive) | `mail-trouble` | `TC > SS` | 1 | ✅ |
| G101 | Meine E-Mails kommen nicht an (my emails do not arrive) | `mail-trouble` | `TC > SS` | 1 | ✅ |
| G102 | Ce mail est-il une arnaque ? (is this email a scam) | `mail-trouble` | `F box=inbox n=1 > R links` | 1 | ✅ |
