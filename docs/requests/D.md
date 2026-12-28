# D. Writing and sending

How to read this table: [requests.md](../requests.md). 179 requests.

| | Request | Skill | Way | Found | Run |
|---|---|---|---|---|---|
| D1 | 샘한테 납기 늦어진다고 메일 써줘 (write an email to Sam that the delivery is delayed) | `compose-email` | findMail for the address, prepareDraft | 2 | ✅ |
| D2 | 이 메일에 정중하게 거절하는 답장 써줘 (write a polite reply declining this email) | `compose-email` | readMessages, prepareDraft reply | 1 | ✅ |
| D3 | reply to everyone that Tuesday works | `compose-email` | prepareDraft replyAll | 1 | ✅ |
| D4 | 이 메일 앤한테 전달해줘 (forward this email to Ann) | `compose-email` | prepareDraft forward | 1 | ✅ |
| D5 | 초안 좀 더 짧게 고쳐줘 (make the email draft shorter) | `compose-email` | prepareDraft draftId | 1 | ✅ |
| D6 | 평소 내 말투로 써줘 (write the email in my usual tone) | `compose-email` | findMail to sent, readMessages, prepareDraft | 1 | 🟡 |
| D7 | 보고서 파일 붙여서 메일 보내줘 (send an email with the report file attached) | `compose-email` | prepareDraft files | 3 | ✅ |
| D8 | 지난번 메일에 있던 계약서 붙여서 새 메일 써줘 (write a new email with the contract from an earlier email attached) | `compose-email` | prepareDraft attachments | 1 | ✅ |
| D9 | send it | `send-via-smtp` | sendDraft | 1 | ✅ |
| D10 | 그래 보내 (yes, send the email) | `send-via-smtp` | sendDraft | 1 | ✅ |
| D11 | 숨은 참조로 회계팀 넣어서 보내줘 (send the email with accounting in bcc) | `compose-email` | prepareDraft bcc | 3 | ✅ |
| D12 | 내일 아침 9시에 보내줘 (send this email tomorrow at 9) | `compose-email` | not possible: draft and a reminder | 2 | ⛔ |
| D13 | 일본어로 답장 써줘 (reply to this email in Japanese) | `compose-email` | readMessages, prepareDraft reply | 1 | 🟡 |
| D14 | 쓰다 만 메일 있어? (do I have unfinished email drafts) | `compose-email` | listDrafts | 1 | ✅ |
| D15 | 회사 주소로 보내줘 (send it from my work address) | `compose-email` | listAccounts, prepareDraft accountId | 3 | ✅ |
| D16 | 열 명한테 각각 이름 넣어서 초대 메일 보내줘 (send ten people an invitation email with their names) | `send-via-smtp` | prepareDraft per person, sendDraft | 1 | 🟡 |
| D17 | 메일 하나 써줘 (write an email) | `compose-email` | `D new` | 1 | 📝 |
| D18 | 새 메일 (new email) | `compose-email` | `D new` | 2 | 📝 |
| D19 | 샘한테 메일 (email to Sam) | `compose-email` | `F from=$person n=1 > D new` | 1 | 📝 |
| D20 | 샘한테 잘 받았다고 답장 (reply to Sam that I got it) | `compose-email` | `F from=$person n=1 r=1 > D reply` | 1 | 📝 |
| D21 | 답장 써줘 (write a reply to this email) | `compose-email` | `F from=$person n=1 r=1 > D reply` | 1 | 📝 |
| D22 | 알겠다고만 답해줘 (just reply to this email that it is fine) | `compose-email` | `D reply` | 1 | 📝 |
| D23 | 짧게 고맙다고 답장해줘 (reply to this email with a short thank you) | `compose-email` | `D reply` | 1 | 📝 |
| D24 | 일정 안 된다고 답장해. 다음 주는 괜찮다고 하고 (reply to this email that I cannot make it but next week is fine) | `compose-email` | `D reply` | 1 | 📝 |
| D25 | 회의 화요일 3시로 하자고 답해줘 (reply to the email suggesting Tuesday at 3 for the meeting) | `compose-email` | `D reply` | 1 | 📝 |
| D26 | 가능한 시간 세 개 제안하는 답장 (reply to the email with three possible times) | `compose-email` | `D reply` | 1 | 📝 |
| D27 | 가격 깎아달라고 정중하게 써줘 (write a polite email asking for a lower price) | `compose-email` | `D new` | 1 | 📝 |
| D28 | 견적 요청 메일 써줘 (write an email asking for a quote) | `compose-email` | `D new` | 1 | 📝 |
| D29 | 납기 독촉 메일 써줘 (write an email pressing for the delivery) | `compose-email` | `D new` | 2 | 📝 |
| D30 | 미수금 독촉 메일, 너무 세지 않게 (a payment reminder email, not too harsh) | `compose-email` | `D new` | 2 | 📝 |
| D31 | 돈 안 준 고객한테 두 번째 독촉 메일 (a second payment reminder email to a customer who has not paid) | `compose-email` | `F w=invoice box=sent n=1 > D reply` | 6 | 📝 |
| D32 | 사과 메일 써줘. 배송이 늦어서 (write an apology email for the late delivery) | `compose-email` | `D new` | 1 | 📝 |
| D33 | 환불 안 된다고 부드럽게 답장 (reply gently to the email that a refund is not possible) | `compose-email` | `D reply` | 1 | 📝 |
| D34 | 환불해 주겠다고 답장 (reply to the email that we will refund) | `compose-email` | `D reply` | 1 | 📝 |
| D35 | 클레임 메일 써줘. 물건이 깨져서 왔어 (write a complaint email, the goods arrived broken) | `compose-email` | `D new` | 10 | 📝 |
| D36 | 휴가 신청 메일 (an email asking for leave) | `compose-email` | `D new` | 2 | 📝 |
| D37 | 병가 메일 써줘 (write a sick leave email) | `compose-email` | `D new` | 1 | 📝 |
| D38 | 사직 메일 (a resignation email) | `compose-email` | `D new` | 2 | 📝 |
| D39 | 감사 인사 메일 (a thank you email) | `compose-email` | `D new` | 1 | 📝 |
| D40 | 축하 메일 써줘 (write a congratulations email) | `compose-email` | `D new` | 1 | 📝 |
| D41 | 조의 메일을 어떻게 쓰지 (how do I write a condolence email) | `compose-email` | `D new` | 1 | 📝 |
| D42 | 자기소개 메일 써줘. 처음 연락하는 거야 (write an email to introduce myself, it is our first contact) | `compose-email` | `D new` | 1 | 📝 |
| D43 | 협업 제안 메일 (an email proposing to work together) | `compose-email` | `D new` | 2 | 📝 |
| D44 | 협찬 제안 거절 답장 (reply to the email declining the sponsorship) | `compose-email` | `D reply` | 2 | 📝 |
| D45 | 면접 일정 확인 답장 (reply to the email confirming the interview) | `compose-email` | `D reply` | 2 | 📝 |
| D46 | 합격 통보 메일 써줘 (write an email telling an applicant they got the job) | `compose-email` | `D new` | 1 | 📝 |
| D47 | 불합격 메일 정중하게 (a polite rejection email to an applicant) | `compose-email` | `D new` | 1 | 📝 |
| D48 | 추천서 부탁 메일 (an email asking for a recommendation letter) | `compose-email` | `D new` | 1 | 📝 |
| D49 | 교수님한테 과제 늦는다고 메일 (an email to my professor that my assignment is late) | `compose-email` | `D new` | 1 | 📝 |
| D50 | 학부모 안내 메일 (an email with information for parents) | `compose-email` | `D new` | 6 | 📝 |
| D51 | 팀 전체에 공지 메일 (an announcement email to the whole team) | `compose-email` | `D new` | 1 | 📝 |
| D52 | 회의 초대 메일 써줘 (write a meeting invitation email) | `compose-email` | `D new` | 1 | 📝 |
| D53 | 회의 취소 메일 (an email cancelling the meeting) | `compose-email` | `D new` | 2 | 📝 |
| D54 | 회의 연기한다고 참석자 전원에게 답장 (reply to all participants of the email that the meeting is postponed) | `compose-email` | `D replyAll` | 2 | 📝 |
| D55 | 시스템 점검 안내 메일 (an email announcing maintenance) | `compose-email` | `D new` | 8 | 📝 |
| D56 | 신제품 소개 메일 초안 (a draft email introducing a new product) | `compose-email` | `D new` | 1 | 📝 |
| D57 | 생일 축하 메일 엄마한테 (a birthday email to my mother) | `compose-email` | `D new` | 6 | 📝 |
| D58 | 집주인한테 수리 요청 메일 (an email asking my landlord for a repair) | `compose-email` | `D new` | 4 | 📝 |
| D59 | 구독 취소해 달라고 회사에 메일 써줘 (write an email to the company to cancel my subscription) | `compose-email` | `D new` | 3 | 📝 |
| D60 | 개인정보 삭제 요청 메일 (an email asking a company to delete my personal data) | `compose-email` | `D new` | 8 | 📝 |
| D61 | 영문으로 메일 써줘 (write the email in English) | `compose-email` | `D new` | 1 | 📝 |
| D62 | 영어로 답장, 격식 있게 (a formal reply to this email in English) | `compose-email` | `D reply` | 1 | 📝 |
| D63 | 독일어로 답장해줘 (reply to this email in German) | `compose-email` | `D reply` | 1 | 📝 |
| D64 | 한국어랑 영어 둘 다 넣어서 (write the email in both Korean and English) | `compose-email` | `D new` | 1 | 📝 |
| D65 | 존댓말로 바꿔줘 (make the email draft more polite) | `compose-email` | `D edit` | 1 | 📝 |
| D66 | 좀 더 친근하게 (make the email draft friendlier) | `compose-email` | `D edit` | 1 | 📝 |
| D67 | 너무 딱딱해. 다시 (the email draft is too stiff, write it again) | `compose-email` | `D edit` | 1 | 📝 |
| D68 | 세 문장으로 줄여 (cut the email draft to three sentences) | `compose-email` | `D edit` | 1 | 📝 |
| D69 | 마지막 문단 빼줘 (take the last paragraph out of the email draft) | `compose-email` | `D edit` | 1 | 📝 |
| D70 | 제목 바꿔줘 (change the subject of the email draft) | `compose-email` | `D edit` | 1 | 📝 |
| D71 | 제목 추천해줘 (suggest a subject for this email draft) | `compose-email` | `D edit` | 1 | 📝 |
| D72 | 날짜 틀렸어. 15일로 고쳐 (the date in the email draft is wrong, make it the 15th) | `compose-email` | `D edit` | 1 | 📝 |
| D73 | 오타 봐줘 (check the email draft for typos) | `compose-email` | `DR` | 1 | ✅ |
| D74 | 맞춤법 검사하고 고쳐줘 초안 (check the spelling of the email draft and correct it) | `compose-email` | `DR > D edit` | 1 | 📝 |
| D75 | 초안 다시 보여줘 (show me the email draft again) | `compose-email` | `DR` | 1 | ✅ |
| D76 | 초안에 전화번호 추가 (add my phone number to the email draft) | `compose-email` | `D edit` | 1 | 📝 |
| D77 | 받는 사람에 안나 추가해 (add Anna as a recipient of the email draft) | `compose-email` | `D edit` | 1 | 📝 |
| D78 | 참조에 팀장님 넣어줘 (put my manager in cc of the email) | `compose-email` | `D new cc` | 1 | 📝 |
| D79 | 숨은 참조로 나도 넣어줘 (put me in bcc of the email) | `compose-email` | `D new bcc` | 2 | 📝 |
| D80 | 받는 사람 바꿔줘. 샘 말고 안나 (change the recipient of the email from Sam to Anna) | `compose-email` | `D edit` | 2 | 📝 |
| D81 | 참조 빼고 샘한테만 답장 (reply only to Sam, without the cc) | `compose-email` | `D reply` | 2 | 📝 |
| D82 | 전체 답장 말고 보낸 사람한테만 (reply to the sender of the email only, not to all) | `compose-email` | `D reply` | 2 | 📝 |
| D83 | 전체 답장으로 해줘 (make the email a reply to all) | `compose-email` | `D replyAll` | 1 | 📝 |
| D84 | 다른 주소로 답장해줘 (send the reply to another address) | `compose-email` | `D reply to` | 1 | 📝 |
| D85 | 이전 내용 인용하지 말고 답장 (reply to the email without quoting it) | `compose-email` | `D reply noquote` | 1 | 📝 |
| D86 | 서명 빼고 (write the email without my signature) | `compose-email` | `D new nosig` | 1 | 📝 |
| D87 | 서명 회사용으로 (use my work signature in the email) | `compose-email` | `D new acct=$work` | 1 | 📝 |
| D88 | 개인 메일 주소로 보내게 해줘 (write it from my personal email address) | `compose-email` | `D new acct=$home` | 1 | 📝 |
| D89 | 굵은 글씨랑 목록 넣어서 예쁘게 (format the email with bold text and a list) | `compose-email` | `D new html` | 1 | 📝 |
| D90 | 표 넣어서 써줘 (write the email with a table in it) | `compose-email` | `D new html` | 10 | 📝 |
| D91 | 링크 걸어서 써줘 (write the email with a link in it) | `compose-email` | `D new html` | - | 📝 |
| D92 | 이미지 본문에 넣어줘 (put an image into the text of the email) | `compose-email` | `D new html files` | 3 | 📝 |
| D93 | 전달하면서 한마디 덧붙여줘 (forward the email with a note from me) | `compose-email` | `D forward` | 1 | 📝 |
| D94 | 이 메일 회계팀에 전달하고 처리해달라고 해 (forward this email to accounting and ask them to handle it) | `compose-email` | `D forward` | 1 | 📝 |
| D95 | 이 대화 전체를 샘한테 전달 (forward the whole email conversation to Sam) | `compose-email` | `D forward` | 1 | 📝 |
| D96 | 첨부 빼고 전달해줘 (forward the email without its attachment) | `compose-email` | `D forward` | 2 | 📝 |
| D97 | 이 메일 세 개 하나로 묶어서 전달 (forward these three emails as one) | `compose-email` | `F n=3 r=3 > D new` | 6 | 📝 |
| D98 | 내 메모 정리해서 메일로 써줘 (turn my notes into an email) | `compose-email` | `D new` | 3 | 📝 |
| D99 | 이 내용으로 메일 써줘: 가격 10% 인상, 1월부터 (write an email with this: price up 10 percent from January) | `compose-email` | `D new` | 2 | 📝 |
| D100 | 말로 할게. 메일로 정리해줘 (I will say it, put it into an email) | `compose-email` | `D new` | 1 | 📝 |
| D101 | 아까 그 메일 답장 초안 이어서 써줘 (go on with the reply draft of that email) | `compose-email` | `DR > D edit` | 8 | 📝 |
| D102 | 어제 쓰던 메일 찾아서 마저 쓰자 (find the email I was writing yesterday and finish it) | `compose-email` | `DR` | 5 | ✅ |
| D103 | 초안 지워줘 (delete the email draft) | `compose-email` | `DR > DD` | 1 | 📝 |
| D104 | 초안 전부 삭제 (delete all my email drafts) | `compose-email` | `DR` | 1 | ✅ |
| D105 | 오래된 초안 정리 (clean up my old email drafts) | `compose-email`, `mail-cleanup` | `DR` | 1 | ✅ |
| D106 | 임시 저장만 해둬 (just save the email as a draft) | `compose-email` | `D new` | 1 | 📝 |
| D107 | 보내지 말고 초안만 (only a draft of the email, do not send it) | `compose-email` | `D new` | 1 | 📝 |
| D108 | 두 가지 버전으로 써줘 (write two versions of the email) | `compose-email` | `D new` | 1 | 📝 |
| D109 | 짧은 거 하나 긴 거 하나 (one short and one long version of the email) | `compose-email` | `D new` | 1 | 📝 |
| D110 | 샘이 물어본 거 하나씩 다 답해줘 (answer every question in Sam's email one by one) | `compose-email` | `F from=$person n=1 r=1 > D reply` | 1 | 📝 |
| D111 | 지난번이랑 똑같은 내용으로 이번 달 것도 (the same email as last time for this month) | `compose-email` | `F box=sent n=3 r=3 > D new` | 8 | 📝 |
| D112 | 작년에 보낸 안내 메일 참고해서 다시 써줘 (write it again based on the announcement email I sent last year) | `compose-email` | `F box=sent before=-300d n=3 r=1 > D new` | 1 | 📝 |
| D113 | 저번에 샘한테 쓴 것처럼 써줘 (write the email like the one I wrote to Sam) | `compose-email` | `F to=$person box=sent n=2 r=2 > D new` | 1 | 📝 |
| D114 | 다시 한번 상기시키는 메일 (a reminder email about my earlier one) | `compose-email` | `F box=sent n=1 r=1 > D reply` | 1 | 📝 |
| D115 | 답 없어서 다시 묻는 메일 써줘 (write a follow-up email because they have not answered) | `compose-email`, `mail-digest` | `W others > D reply` | 1 | 📝 |
| D116 | write to Sam that I'll be late (write an email to Sam that I will be late) | `compose-email` | `D new` | 1 | 📝 |
| D117 | draft a reply saying no but keep the door open (draft a reply to this email saying no but keep the door open) | `compose-email` | `D reply` | 1 | 📝 |
| D118 | tell them we accept (reply to their email that we accept) | `compose-email` | `D reply` | 2 | 📝 |
| D119 | ask them for the tracking number (write an email asking them for the tracking number) | `compose-email` | `D new` | 6 | 📝 |
| D120 | decline the meeting (reply to the email declining the meeting) | `compose-email` | `D reply` | 1 | 📝 |
| D121 | cc my boss on this (cc my boss on this email) | `compose-email` | `D edit` | 2 | 📝 |
| D122 | make it sound less desperate (make the email draft sound less desperate) | `compose-email` | `D edit` | 1 | 📝 |
| D123 | add a line about the deadline (add a line about the deadline to the email draft) | `compose-email` | `D edit` | 1 | 📝 |
| D124 | fix the grammar in my draft (fix the grammar in my email draft) | `compose-email` | `DR > D edit` | 1 | 📝 |
| D125 | reply in the same language they used (reply to this email in the language they used) | `compose-email` | `D reply` | 1 | 📝 |
| D126 | write a cold email to a potential client | `compose-email` | `D new` | 1 | 📝 |
| D127 | 요일이랑 날짜 맞는지 확인하고 써줘 (check that weekday and date match and write the email) | `compose-email` | `D new` | 2 | 📝 |
| D128 | 첨부한다고 써놓고 첨부 안 했는지 봐줘 (check whether I wrote attached but attached nothing in the email draft) | `compose-email` | `DR` | 1 | ✅ |
| D129 | 이 초안 보내도 괜찮을까? (is this email draft fine to send) | `compose-email`, `send-via-smtp` | `DR` | 1 | ✅ |
| D130 | 실례되는 표현 있는지 봐줘 (check my email draft for impolite wording) | `compose-email` | `DR` | 1 | ✅ |
| D131 | 받는 사람 주소 맞아? (is the recipient's address in the email draft right) | `compose-email`, `send-via-smtp` | `DR > CT` | 1 | ✅ |
| D132 | 보내기 전에 한번 읽어줘 (read me the email before it is sent) | `send-via-smtp`, `compose-email` | `DR` | 3 | ✅ |
| D133 | 이대로 보내줘 (send the email as it is) | `send-via-smtp` | `SD` | 1 | 📝 |
| D134 | 응 보내 (yes, send the email) | `send-via-smtp` | `SD` | 1 | 📝 |
| D135 | 오케이 발송 (okay, send the email) | `send-via-smtp` | `SD` | 1 | 📝 |
| D136 | ok go (okay, send the email) | `send-via-smtp` | `SD` | 1 | 📝 |
| D137 | ship it (send the email draft) | `send-via-smtp` | `SD` | 1 | 📝 |
| D138 | 보내고 나한테도 사본 보내줘 (send the email and a copy to me) | `send-via-smtp`, `compose-email` | `D new bcc > SD` | 3 | 📝 |
| D139 | 초안 세 개 다 보내줘 (send all three email drafts) | `send-via-smtp` | `DR > SD` | 1 | 📝 |
| D140 | 아까 써둔 메일 보내줘 (send the email I wrote earlier) | `send-via-smtp` | `DR > SD` | 1 | 📝 |
| D141 | 샘한테 쓴 초안 보내 (send the draft to Sam) | `send-via-smtp` | `DR > SD` | 2 | 📝 |
| D142 | 수정한 걸로 보내 (send the corrected email) | `send-via-smtp` | `SD` | 1 | 📝 |
| D143 | 잠깐 보내지 마 (wait, do not send the email) | `send-via-smtp`, `compose-email` | `DR` | 2 | ✅ |
| D144 | 방금 보낸 메일 취소해줘 (take back the email I just sent) | `send-via-smtp` | `NO` | 2 | ⛔ |
| D145 | 보낸 메일 회수 가능해? (can I recall an email I sent) | `send-via-smtp` | `NO` | 2 | ⛔ |
| D146 | 보낸 메일 수정하고 싶어 (I want to change an email I already sent) | `send-via-smtp`, `compose-email` | `NO` | 1 | ⛔ |
| D147 | 잘못 보냈어. 정정 메일 써줘 (I sent the wrong thing, write a correction email) | `compose-email` | `F box=sent n=1 r=1 > D reply` | 2 | 📝 |
| D148 | 첨부 빼먹고 보냈어. 다시 보내줘 (I forgot the attachment, send the email again with it) | `compose-email`, `mail-attachments` | `F box=sent n=1 r=1 > D reply files` | 1 | 📝 |
| D149 | 상대가 읽었는지 알 수 있어? (can I see whether they read my email) | `send-via-smtp`, `mail-trouble` | `NO` | 2 | ⛔ |
| D150 | 읽음 확인 요청 넣어줘 (ask for a read receipt with the email) | `send-via-smtp`, `compose-email` | `NO` | 1 | ⛔ |
| D151 | 다음 주 월요일에 자동으로 보내줘 (send this email automatically next Monday) | `compose-email`, `send-via-smtp` | `NO` | 6 | ⛔ |
| D152 | 30분 뒤에 보내 (send the email in 30 minutes) | `compose-email`, `send-via-smtp` | `NO` | 1 | ⛔ |
| D153 | 매달 1일에 이 메일 보내줘 (send this email on the first of every month) | `compose-email`, `send-via-smtp` | `NO` | 6 | ⛔ |
| D154 | 비밀번호 걸어서 보내줘 (send the email protected with a password) | `compose-email`, `send-via-smtp` | `NO` | 2 | ⛔ |
| D155 | 암호화해서 보낼 수 있어? (can you send the email encrypted) | `send-via-smtp`, `compose-email` | `NO` | 1 | ⛔ |
| D156 | 고객 명단에 있는 사람들한테 한 통씩 보내줘 (send an email to each person on the customer list) | `send-via-smtp`, `mail-to-work` | `X:sheet > D new > SD` | 1 | 🟡 |
| D157 | 이름만 바꿔서 다섯 명한테 보내줘 (send it to five people, only the name differs) | `send-via-smtp` | `D new > SD` | 1 | 📝 |
| D158 | 200명한테 단체 메일 (a bulk email to 200 people) | `send-via-smtp` | `D new > SD` | 3 | 📝 |
| D159 | 서로 주소 안 보이게 여러 명한테 보내줘 (send the email to several people without showing them each other's address) | `send-via-smtp`, `compose-email` | `D new bcc` | 1 | 📝 |
| D160 | 파일 두 개 첨부해서 샘한테 (an email to Sam with two files attached) | `compose-email`, `mail-attachments` | `D new files` | 1 | 📝 |
| D161 | 스크린샷 붙여서 버그 신고 메일 (a bug report email with a screenshot attached) | `compose-email` | `D new files` | 4 | 📝 |
| D162 | 이력서 첨부해서 지원 메일 써줘 (write an application email with my resume attached) | `compose-email` | `D new files` | 2 | 📝 |
| D163 | 바탕화면에 있는 PDF 보내줘 (email the PDF from my desktop) | `compose-email`, `mail-attachments` | `X:files > D new files` | 1 | 🟡 |
| D164 | 폴더에 있는 사진들 메일로 보내줘 (email the photos in this folder) | `compose-email`, `mail-attachments` | `X:files > D new files` | 1 | 🟡 |
| D165 | 첨부 용량 너무 큰데 보낼 수 있어? (the attachment is very big, can it be emailed) | `compose-email`, `mail-attachments` | `NO` | 1 | ⛔ |
| D166 | 이 문서 PDF로 메일에 붙여줘 (attach this document as a PDF to an email) | `compose-email`, `mail-to-work` | `X:docs > D new files` | 2 | 🟡 |
| D167 | 이 시트를 엑셀로 첨부해서 보내줘 (email this spreadsheet as an Excel attachment) | `compose-email`, `mail-to-work` | `X:sheet > D new files` | 1 | 🟡 |
| D168 | 샘 주소 모르는데 찾아서 보내줘 (I do not know Sam's address, find it and write the email) | `compose-email` | `CT > D new` | 2 | 📝 |
| D169 | Kim이 여러 명인데 어느 Kim이야? (there are several Kims, which one gets the email) | `compose-email`, `find-email` | `CT query=kim` | 6 | ✅ |
| D170 | 답장 문구 세 개만 추천 (suggest three short replies to this email) | `compose-email` | `F from=$person n=1 r=1` | 1 | ✅ |
| D171 | 이 메일 답 안 해도 되나? (do I need to answer this email at all) | `compose-email`, `mail-digest` | `F from=$person n=1 r=1` | 1 | ✅ |
| D172 | 부재중 자동응답 켜줘 (turn on my out of office reply) | `compose-email`, `mail-cleanup` | `NO` | 1 | ⛔ |
| D173 | 서명 바꿔줘 (change my email signature) | `compose-email` | `NO` | 1 | ⛔ |
| D174 | 메일 템플릿으로 저장해줘 (save this email as a template) | `compose-email`, `mail-to-work` | `X:docs` | 2 | ⬜ |
| D175 | 내가 보낸 메일들 말투 분석해줘 (analyze the tone of the emails I send) | `compose-email`, `mail-digest` | `F box=sent n=10 r=10` | 1 | ✅ |
| D176 | ドイツ語で返信を書いて (write a reply to this email in German) | `compose-email` | `D reply` | 1 | 📝 |
| D177 | Schreib eine kurze Absage (write a short email declining) | `compose-email` | `D reply` | 1 | 📝 |
| D178 | Escribe un correo a Ana para confirmar la cita (write an email to Ana to confirm the appointment) | `compose-email` | `D new` | 1 | 📝 |
| D179 | Réponds que je suis d'accord (reply to the email that I agree) | `compose-email` | `D reply` | - | 📝 |
