# B. Finding earlier mail

How to read this table: [requests.md](../requests.md). 167 requests.

| | Request | Skill | Way | Found | Run |
|---|---|---|---|---|---|
| B1 | 작년에 도메인 산 영수증 찾아줘 (find the receipt email for the domain I bought last year) | `find-email` | findMail words after before | 1 | ✅ |
| B2 | what did Anna write about the invoice? | `find-email` | findMail from words | 1 | ✅ |
| B3 | 내가 지난달에 김 대표한테 보낸 메일 찾아줘 (find the email I sent to Mr Kim last month) | `find-email` | findMail to mailbox sent | 1 | ✅ |
| B4 | mails with attachments from March | `find-email` | findMail hasAttachment after before | 3 | ✅ |
| B5 | 별표 해 둔 메일 보여줘 (show my starred emails) | `find-email` | findMail starred | 1 | ✅ |
| B6 | 견적서 메일 어디 있지? 제목은 기억 안 나 (find the email with the quote, I do not remember the subject) | `find-email` | findMail words, second word | 1 | ✅ |
| B7 | 스팸함에 잘못 들어간 메일 찾아줘 (find an email that wrongly went to the spam folder) | `find-email` | findMail mailbox spam | 1 | ✅ |
| B8 | 5년 전에 주고받은 계약 메일 찾아줘 (find a contract email from five years ago) | `find-email` | findMail before, server | 1 | ✅ |
| B9 | 이 회사하고 메일을 언제부터 주고받았어? (since when have I been emailing with this company) | `find-email` | getSender, findMail | 1 | ✅ |
| B10 | find the email with the flight booking number | `find-email` | findMail words | 1 | ✅ |
| B11 | 두 계정 다 뒤져서 그 사람 메일 찾아줘 (search both email accounts for mails from this person) | `find-email` | findMail from | 1 | ✅ |
| B12 | 휴지통에 있는 메일에서 찾아줘 (search for an email in the trash) | `find-email` | findMail mailbox trash | 1 | ✅ |
| B13 | 제목에 회의록이 들어간 메일 전부 (all emails with meeting minutes in the subject) | `find-email` | findMail subject, before for the next page | 1 | ✅ |
| B14 | 주문 번호 있는 메일 찾아줘 (find the email with the order number) | `find-email` | `F w=order` | 2 | ✅ |
| B15 | 영수증 다 찾아줘 (find all receipt emails) | `find-email`, `mail-to-work` | `F w=receipt n=50` | 1 | ✅ |
| B16 | 이번 달 청구서 메일 (this month's invoice emails) | `find-email` | `F w=invoice after=-30d` | 2 | ✅ |
| B17 | 지난주 금요일에 온 메일 (emails that came last Friday) | `find-email`, `inspect-inbox` | `F after=-8d before=-7d` | 1 | ✅ |
| B18 | 작년 12월에 온 메일 보여줘 (show emails from last December) | `find-email` | `F after=2025-12-01 before=2026-01-01` | 2 | ✅ |
| B19 | emails from last summer | `find-email` | `F after=2026-06-01 before=2026-09-01` | 1 | ✅ |
| B20 | 3월 1일부터 3월 15일 사이 메일 (emails between March 1 and March 15) | `find-email` | `F after=2026-03-01 before=2026-03-16` | 1 | ✅ |
| B21 | find the first email I ever got from Acme | `find-email` | `F from=$company srv=always` | 1 | ✅ |
| B22 | 샘한테서 마지막으로 온 메일 (the last email from Sam) | `find-email` | `F from=$person n=1 r=1` | 2 | ✅ |
| B23 | 샘하고 주고받은 메일 전부 (all emails between Sam and me) | `find-email` | `F from=$person > F to=$person` | 1 | ✅ |
| B24 | 내가 샘한테 마지막으로 보낸 메일 (the last email I sent to Sam) | `find-email` | `F to=$person box=sent n=1 r=1` | 2 | ✅ |
| B25 | 이 주소로 온 메일 있어? (is there an email from this address) | `find-email` | `F from=$person` | 1 | ✅ |
| B26 | 이 도메인에서 온 메일 전부 (all emails from this domain) | `find-email` | `F from=$domain n=50` | 2 | ✅ |
| B27 | find mails from anyone at acme.example | `find-email` | `F from=$domain` | 1 | ✅ |
| B28 | 한국어로 '세금'이라고 쓴 메일 (emails with the word tax in them) | `find-email` | `F w=세금` | 1 | ✅ |
| B29 | 세금계산서 메일 찾아줘 (find the tax invoice email) | `find-email` | `F w=세금계산서` | 3 | ✅· |
| B30 | 계약서 보낸 메일 찾아 (find the email in which I sent the contract) | `find-email` | `F w=contract box=sent` | 1 | ✅ |
| B31 | 내가 첨부해서 보낸 파일 찾아줘 (find the file I sent as an email attachment) | `find-email`, `mail-attachments` | `F att box=sent` | 1 | ✅ |
| B32 | 첨부 있는 메일 중에 샘이 보낸 거 (emails with attachments from Sam) | `find-email`, `mail-attachments` | `F att from=$person` | 1 | ✅· |
| B33 | PDF 첨부된 메일 (emails with a PDF attached) | `find-email`, `mail-attachments` | `F att w=pdf` | 1 | ✅ |
| B34 | 큰 첨부파일 있는 메일 찾아줘 (find emails with large attachments) | `find-email` | `SV q=larger:5M` | 3 | ✅ |
| B35 | find emails larger than 10 MB | `find-email` | `SV q=larger:10M` | 2 | ✅ |
| B36 | 파일 이름에 견적 들어간 첨부 메일 (emails whose attachment name contains quote) | `find-email`, `mail-attachments` | `SV q=filename:quote` | 1 | ✅· |
| B37 | 안 읽은 메일 중에 은행에서 온 거 (unread emails from the bank) | `find-email`, `inspect-inbox` | `F unread from=bank` | 2 | ✅ |
| B38 | 제목이 'Re: 미팅'인 메일 (the email whose subject is Re: meeting) | `find-email` | `F subj=meeting` | 1 | ✅ |
| B39 | 제목에 invoice 들어간 거 (emails with invoice in the subject) | `find-email` | `F subj=invoice` | 1 | ✅ |
| B40 | 정확히 "please find attached"라고 쓴 메일 (emails that contain exactly please find attached) | `find-email` | `SV q='"please find attached"'` | 3 | ✅ |
| B41 | 본문에 전화번호 있던 메일 어디 갔지 (where is the email that had the phone number in it) | `find-email` | `F w=phone` | 1 | ✅ |
| B42 | 와이파이 비밀번호 알려준 메일 (the email that told me the wifi password) | `find-email` | `F w=wifi` | 2 | ✅ |
| B43 | 호텔 예약 확인 메일 찾아줘 (find the hotel booking confirmation email) | `find-email` | `F w=hotel` | 1 | ✅ |
| B44 | flight confirmation for next month (the flight confirmation email for next month) | `find-email` | `F w=flight` | 2 | ✅ |
| B45 | 기차표 메일 (the email with my train ticket) | `find-email` | `F w=train` | 2 | ✅ |
| B46 | 공연 티켓 메일 찾아 (find the email with the concert ticket) | `find-email` | `F w=ticket` | 1 | ✅ |
| B47 | 보험 갱신 메일 언제 왔었지 (when did the insurance renewal email come) | `find-email` | `F w=insurance` | 2 | ✅ |
| B48 | 서버 만료 안내 메일 (the email about the server expiring) | `find-email` | `F w=server` | 1 | ✅ |
| B49 | 도메인 갱신 메일 찾아줘 (find the domain renewal email) | `find-email` | `F w=domain` | 2 | ✅ |
| B50 | 구독 갱신 안내 온 거 있나 (is there an email about a subscription renewal) | `find-email` | `F w=renewal` | 6 | ✅ |
| B51 | 이번에 가격 올린다는 메일 (the email saying the price will go up) | `find-email` | `F w=price` | 7 | ✅ |
| B52 | 회원 탈퇴 확인 메일 (the email that confirms my account was closed) | `find-email` | `F w=account` | 3 | ✅ |
| B53 | 송장 번호 들어 있는 메일 (the email with the tracking number) | `find-email` | `F w=tracking` | 3 | ✅ |
| B54 | 택배 추적 링크 있는 메일 줘 (give me the email with the parcel tracking link) | `find-email` | `F w=tracking r=1 > R links` | 2 | ✅ |
| B55 | 입금 확인 메일 찾아줘 (find the payment received email) | `find-email` | `F w=payment` | 2 | ✅ |
| B56 | 환불 처리됐다는 메일 (the email that says my refund was made) | `find-email` | `F w=refund` | 3 | ✅ |
| B57 | 라이선스 키 받은 메일 찾아줘 (find the email with my license key) | `find-email` | `F w=license` | 1 | ✅ |
| B58 | find my license key for the photo app (find the email with my license key for the photo app) | `find-email` | `F w=license r=3` | 1 | ✅ |
| B59 | 시리얼 넘버 메일로 받았던 거 (the serial number I got by email) | `find-email` | `F w=serial` | 1 | ✅ |
| B60 | 비밀번호 바뀌었다는 메일 온 적 있어? (did I ever get an email that my password was changed) | `find-email` | `F w=password` | 4 | ✅ |
| B61 | 로그인 알림 메일 다 보여줘 (show all sign-in alert emails) | `find-email` | `F w=sign-in n=50` | 6 | ✅ |
| B62 | 학교에서 온 메일 (emails from the school) | `find-email` | `F from=school` | 1 | ✅ |
| B63 | 병원 예약 메일 (the email with my doctor appointment) | `find-email` | `F w=appointment` | 1 | ✅ |
| B64 | 이사 견적 받은 메일들 (emails with moving quotes) | `find-email` | `F w=quote` | 6 | ✅ |
| B65 | 집주인하고 메일한 거 찾아줘 (find my emails with my landlord) | `find-email` | `F w=rent` | 1 | ✅ |
| B66 | 변호사가 보낸 메일 (the email from my lawyer) | `find-email` | `F w=legal` | 1 | ✅ |
| B67 | 회계사하고 주고받은 메일 최근 거부터 (emails with my accountant, newest first) | `find-email` | `F w=tax` | 2 | ✅ |
| B68 | 세무사가 자료 달라고 한 메일 (the email in which the tax adviser asked for documents) | `find-email` | `F w=tax r=3` | 3 | ✅ |
| B69 | find the thread about the office move (find the email thread about the office move) | `find-email` | `F w=office` | 6 | ✅ |
| B70 | the email where they gave me a discount | `find-email` | `F w=discount` | 1 | ✅ |
| B71 | 그 노란 로고 회사에서 온 메일 뭐더라 (what was the email from the company with the yellow logo) | `find-email` | `F box=inbox n=50` | 1 | ✅ |
| B72 | 이름은 모르겠고 도메인이 .de인 사람 메일 (an email from someone whose address ends in .de) | `find-email` | `F from=.de` | 2 | ✅ |
| B73 | 메일 하나 찾아줘. 작년 봄쯤이고 이사 얘기였어 (find an email from about last spring, it was about moving) | `find-email` | `F w=move after=2026-03-01 before=2026-06-01` | 1 | ✅ |
| B74 | 누가 전시회 얘기한 메일 있었는데 (someone wrote about an exhibition in an email) | `find-email` | `F w=exhibition` | 1 | ✅ |
| B75 | 내가 언제 이 서비스에 가입했지? 메일로 확인해줘 (when did I sign up for this service, check my email) | `find-email` | `F from=$company w=welcome` | 3 | ✅· |
| B76 | 이 사람한테 메일 보낸 적 있어? (have I ever emailed this person) | `find-email` | `F to=$person box=sent n=1` | 1 | ✅ |
| B77 | 샘이 보낸 메일 총 몇 통이야? (how many emails has Sam sent me in total) | `find-email` | `GS` | 2 | ✅ |
| B78 | 이 회사에 마지막으로 답장한 게 언제야? (when did I last reply to this company) | `find-email` | `F to=$domain box=sent n=1` | 2 | ✅ |
| B79 | 작년에 이 고객이 뭐라고 했었지? (what did this customer write last year) | `find-email`, `mail-digest` | `F from=$person before=-300d r=3` | 2 | ✅· |
| B80 | 보관함에서 찾아줘 (search in my mail archive) | `find-email` | `F box=archive n=20` | 1 | ✅ |
| B81 | 보낸 메일함에서 견적 찾아줘 (look for the quote in my sent emails) | `find-email` | `F box=sent w=quote` | 1 | ✅ |
| B82 | 스팸이랑 휴지통까지 다 뒤져 (search my email everywhere including spam and trash) | `find-email` | `F w=invoice > F w=invoice box=spam > F w=invoice box=trash` | 1 | ✅· |
| B83 | 지운 메일 찾을 수 있어? (can you find an email I deleted) | `find-email` | `F box=trash` | 2 | ✅ |
| B84 | 실수로 지운 메일 복구해줘 (restore an email I deleted by mistake) | `find-email`, `mail-cleanup`, `inspect-inbox` | `F box=trash n=5 > MV` | 1 | 📝 |
| B85 | 이 메일하고 비슷한 메일 더 찾아줘 (find more emails like this one) | `find-email` | `F box=inbox n=1 > F from=$company` | 1 | ✅ |
| B86 | 같은 대화에 있는 앞선 메일 보여줘 (show the earlier emails of this conversation) | `find-email`, `mail-digest` | `F box=inbox n=1 > RT` | 2 | ✅ |
| B87 | 이 메일에 대한 내 답장 찾아줘 (find my reply to this email) | `find-email` | `F box=sent n=1 r=1` | 3 | ✅ |
| B88 | 참조로만 받은 메일 찾아줘 (find emails where I was only in cc) | `find-email` | `F to=$me n=50 > R` | 1 | ✅ |
| B89 | 단체 메일 말고 나한테만 온 거 (emails sent only to me, not to a group) | `find-email` | `F box=inbox n=50` | 3 | ✅ |
| B90 | 연말에 온 메일 중 제목에 bonus (emails from the end of the year with bonus in the subject) | `find-email` | `F subj=bonus after=2025-12-15 before=2026-01-15` | 1 | ✅· |
| B91 | 영어로 온 메일만 찾아줘 (find only the emails written in English) | `find-email` | `F n=20 r=5` | 1 | ✅ |
| B92 | 중국에서 온 메일 있었지? 공장 쪽 (there was an email from China, from the factory) | `find-email` | `F w=factory` | 1 | ✅ |
| B93 | show me every mail that mentions budget and Q3 | `find-email` | `F w='budget Q3'` | 1 | ✅ |
| B94 | 가격이랑 납기가 같이 나온 메일 (emails that mention both price and delivery date) | `find-email` | `F w='price delivery'` | 1 | ✅ |
| B95 | 샘이나 안나가 보낸 메일 (emails from either Sam or Anna) | `find-email` | `F from=$person > F from=$company` | 1 | ✅ |
| B96 | 광고 빼고 '할인' 들어간 메일 (emails that mention discount but are not ads) | `find-email` | `F w=discount n=30` | 1 | ✅ |
| B97 | 영수증인데 금액이 100달러 넘는 거 (receipt emails of more than 100 dollars) | `find-email`, `mail-to-work` | `F w=receipt n=30 r=5` | 6 | ✅ |
| B98 | 별표한 메일 중에 계약 관련 (starred emails about the contract) | `find-email` | `F star w=contract` | 2 | ✅· |
| B99 | 이 태그 붙은 메일 보여줘 (show the emails with this tag) | `find-email` | `TG > TL` | 2 | ✅ |
| B100 | 태그 뭐 뭐 있지? 메일에 (which email tags do I have) | `find-email`, `mail-cleanup` | `TG` | 1 | ✅ |
| B101 | 메일을 표로 보여줘. 보낸 사람이랑 날짜순으로 (show my emails as a table by sender and date) | `find-email` | `TL` | 2 | ✅ |
| B102 | sort my inbox by sender | `find-email` | `TL sort=from` | 3 | ✅ |
| B103 | 가장 오래된 안 읽은 메일 뭐야 (what is my oldest unread email) | `find-email` | `TL` | 3 | ✅ |
| B104 | 메일 표에 '상태' 열 추가해줘 (add a status column to the email table) | `find-email` | `NW:saveTableColumn` | 7 | 📝 |
| B105 | 제일 긴 메일 대화가 뭐야? (which is my longest email conversation) | `find-email` | `TL sort=count` | 3 | ✅ |
| B106 | 이 사람 연락처 메일에서 찾아줘 (find this person's contact details in my emails) | `find-email`, `mail-to-work` | `F from=$person n=3 r=3` | 1 | ✅ |
| B107 | 샘 이메일 주소 뭐야? (what is Sam's email address) | `find-email` | `F from=$person n=1` | 1 | ✅ |
| B108 | Anna 회사 이름이 뭐였지? 서명에 있을 텐데 (what was Anna's company, it should be in the email signature) | `find-email` | `F from=$person n=3 r=3` | 2 | ✅ |
| B109 | 이 사람 전화번호 메일 서명에 있나 (is this person's phone number in an email signature) | `find-email` | `F from=$person n=3 r=3` | 7 | ✅ |
| B110 | 주소록에서 '김' 찾아줘 (find Kim among my email contacts) | `find-email` | `CT query=kim` | 1 | ✅ |
| B111 | 내가 메일 보냈던 사람들 목록 (the list of people I have emailed) | `find-email`, `mail-to-work` | `CT` | 3 | ✅ |
| B112 | 링크 공유해준 메일 찾아줘 문서 링크 (find the email in which someone shared a document link) | `find-email` | `F w=document r=3 > R links` | 1 | ✅ |
| B113 | 화상회의 링크 있는 메일 (the email with the video meeting link) | `find-email` | `F w=meeting > R links` | 1 | ✅ |
| B114 | 회의 주소 메일로 왔는데 어디 (where is the email with the address of the meeting) | `find-email` | `F w=address` | 1 | ✅ |
| B115 | 초대장 메일 찾아줘 (find the invitation email) | `find-email` | `F w=invitation` | 1 | ✅ |
| B116 | 설문조사 메일 어디 갔어 (where did the survey email go) | `find-email` | `F w=survey` | 1 | ✅ |
| B117 | 지원서 냈던 회사들 메일 (emails from the companies I applied to) | `find-email` | `F w=application` | 1 | ✅ |
| B118 | 합격했다는 메일 찾아줘 (find the email that says I was accepted) | `find-email` | `F w=congratulations` | 6 | ✅ |
| B119 | 카드 명세서 메일 (the email with my card statement) | `find-email` | `F w=statement` | 3 | ✅ |
| B120 | 통신비 청구 메일 최근 세 달치 (phone bill emails of the last three months) | `find-email`, `mail-to-work` | `F w=bill after=-92d` | 3 | ✅ |
| B121 | 전기요금 고지 메일 (the email with the electricity bill) | `find-email` | `F w=electricity` | 3 | ✅ |
| B122 | 보낸 견적서 중에 제일 최근 거 (the newest quote I sent by email) | `find-email` | `F w=quote box=sent n=1` | 3 | ✅ |
| B123 | 내가 작년에 거절한 제안 메일 (the offer I declined by email last year) | `find-email` | `F w=offer before=-300d` | 1 | ✅ |
| B124 | 그 사람 뭐라고 했더라, 비용은 자기네가 낸다고 (what did they write in the email, that they would pay the cost) | `find-email` | `F w=cost r=5` | 8 | ✅ |
| B125 | 누가 '승인'이라고 쓴 메일 있어? (is there an email in which someone wrote approved) | `find-email` | `F w=approved` | 7 | ✅ |
| B126 | 프로젝트 이름으로 메일 찾아줘 (find emails by the name of the project) | `find-email` | `F w=$word` | 1 | ✅ |
| B127 | 이 프로젝트 관련해서 처음 온 메일 (the first email about this project) | `find-email` | `F w=$word n=50` | 1 | ✅ |
| B128 | 검색해도 안 나와. 서버에서 찾아줘 (nothing comes up, search on the mail server) | `find-email` | `F w=$word srv=always` | 3 | ✅ |
| B129 | 옛날 메일은 여기 다 없는 거 아냐? 다 찾아봐 (are the old emails not here, search them all) | `find-email` | `F w=invoice before=-700d srv=always` | 1 | ✅ |
| B130 | search gmail for has:attachment from:acme (search my Gmail with has:attachment from:acme) | `find-email` | `SV q='has:attachment'` | 2 | ✅ |
| B131 | use Gmail search: is:important newer_than:7d (search my Gmail with is:important newer_than:7d) | `find-email` | `SV q='is:important newer_than:7d'` | 1 | ✅· |
| B132 | 제목 없는 메일 찾아줘 (find emails without a subject) | `find-email` | `TL` | 1 | ✅ |
| B133 | 나한테 내가 보낸 메일 (emails I sent to myself) | `find-email` | `F from=$me to=$me` | 2 | ✅ |
| B134 | 메모로 나한테 보낸 메일 찾아줘 (find the note I emailed to myself) | `find-email` | `F from=$me to=$me n=10` | 1 | ✅ |
| B135 | 회사 계정에서만 찾아줘 (search only in my work email) | `find-email` | `F w=invoice acct=$work` | 1 | ✅ |
| B136 | 개인 계정 보낸 메일 중 지난달 것 (emails sent last month from my personal account) | `find-email` | `F box=sent acct=$home after=-60d before=-28d` | 2 | ✅ |
| B137 | 두 계정 중 어디로 왔는지 모르겠는데 가입 메일 (a sign-up email, I do not know which of my accounts got it) | `find-email` | `F w=welcome` | 6 | ✅ |
| B138 | 받는 사람이 여러 명인 메일에서 안나가 언제 빠졌지? (when was Anna dropped from the recipients of this email thread) | `find-email`, `mail-digest` | `F from=$person n=1 > RT` | 3 | ✅ |
| B139 | 가장 최근에 메일한 고객 다섯 명 (the five customers I emailed most recently) | `find-email`, `mail-to-work` | `F box=sent n=20` | 3 | ✅ |
| B140 | 이 메일 보낸 사람 전에도 연락한 적 있어? (has the sender of this email written to me before) | `find-email`, `mail-trouble` | `F box=inbox n=1 > F from=$company` | 2 | ✅ |
| B141 | 이 메일 스크린샷 말고 원래 메일 찾아줘 (find the original email, not the screenshot) | `find-email` | `F w=screenshot` | 2 | ✅ |
| B142 | 전달받은 메일 원래 누가 보낸 거야? (who originally sent this forwarded email) | `find-email`, `inspect-inbox` | `F subj=Fwd n=3 r=1` | 1 | ✅ |
| B143 | Fwd로 시작하는 메일들 (emails whose subject starts with Fwd) | `find-email` | `F subj=Fwd:` | 1 | ✅ |
| B144 | 자동 응답 메일 온 거 있어? (did I get any automatic reply emails) | `find-email` | `F subj=automatic` | 7 | ✅ |
| B145 | 부재중 답장 온 사람 (who sent me an out of office reply) | `find-email` | `F w='out of office'` | 3 | ✅ |
| B146 | 달력 초대 메일들 (emails with calendar invitations) | `find-email`, `mail-attachments` | `F att w=invite` | 1 | ✅ |
| B147 | 이미지 첨부된 메일 (emails with images attached) | `find-email`, `mail-attachments` | `F att w=image` | 1 | ✅ |
| B148 | 엑셀 파일 받았던 메일 언제였지 (when did I get the email with the Excel file) | `find-email`, `mail-attachments` | `F att w=xlsx` | 1 | ✅· |
| B149 | zip 파일 보낸 사람 누구였지 (who emailed me the zip file) | `find-email`, `mail-attachments` | `F att w=zip` | 2 | ✅ |
| B150 | 로고 파일 받은 메일 찾아줘 (find the email with the logo file) | `find-email`, `mail-attachments` | `F att w=logo` | 1 | ✅ |
| B151 | 이번 분기 샘한테 보낸 메일 (emails I sent to Sam this quarter) | `find-email` | `F to=$person box=sent after=-90d` | 1 | ✅ |
| B152 | 2024년에 온 메일 몇 개나 돼? (how many emails did I get in 2024) | `find-email` | `F after=2024-01-01 before=2025-01-01 n=50` | 3 | ✅ |
| B153 | 생일 축하 메일들 (birthday emails) | `find-email` | `F w=birthday` | 2 | ✅ |
| B154 | 감사하다고 한 고객 메일 모아줘 (collect the emails in which customers thanked me) | `find-email`, `mail-to-work` | `F w=thank n=30` | 1 | ✅ |
| B155 | 불만 메일 찾아줘 (find complaint emails) | `find-email`, `mail-to-work` | `F w=complaint` | 1 | ✅ |
| B156 | 화난 고객 메일 있어? (is there an email from an angry customer) | `find-email`, `mail-digest` | `F box=inbox n=20 r=5` | 1 | ✅ |
| B157 | find the mail about the bug in the export (find the email about the bug in the export) | `find-email` | `F w=export` | 8 | ✅ |
| B158 | find that email with the poem | `find-email` | `F w=poem` | 1 | ✅ |
| B159 | Where's the email with the Zoom link for tomorrow? | `find-email` | `F w=zoom after=-14d r=2 > R links` | 2 | ✅ |
| B160 | who emailed me about the partnership? | `find-email` | `F w=partnership` | 2 | ✅ |
| B161 | did I ever get a contract from them? (did I ever get a contract by email from them) | `find-email` | `F from=$company w=contract` | 1 | ✅· |
| B162 | when did they first mention the delay? (when did they first mention the delay in their emails) | `find-email`, `mail-digest` | `F w=delay n=50` | 1 | ✅ |
| B163 | the attachment Anna sent on Monday (the email attachment Anna sent on Monday) | `find-email`, `mail-attachments` | `F from=$person att after=-8d` | 1 | ✅· |
| B164 | Finde die Rechnung vom Oktober (find the invoice email from October) | `find-email` | `F w=Rechnung after=2026-10-01 before=2026-11-01` | 3 | ✅· |
| B165 | 昨日のメールを探して (find yesterday's emails) | `find-email`, `inspect-inbox` | `F after=-2d before=-1d` | 1 | ✅ |
| B166 | Busca el correo de la reserva (find the email with the booking) | `find-email` | `F w=reserva` | 1 | ✅· |
| B167 | Cherche le mail de la banque (find the email from the bank) | `find-email` | `F from=banque` | 2 | ✅ |
