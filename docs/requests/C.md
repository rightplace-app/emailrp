# C. Summaries and answers that are due

How to read this table: [requests.md](../requests.md). 117 requests.

| | Request | Skill | Way | Found | Run |
|---|---|---|---|---|---|
| C1 | 오늘 온 메일 요약해줘 (summarize the emails that came today) | `mail-digest` | findMail, readMessages | 1 | ✅ |
| C2 | anything important in my mail this morning? | `mail-digest` | findMail, listWaiting, readMessages | 1 | ✅ |
| C3 | 내가 아직 답장 안 한 메일 뭐 있어? (which emails have I not answered yet) | `mail-digest` | listWaiting | 1 | ✅ |
| C4 | who has not answered me? | `mail-digest` | listWaiting others | 1 | ✅ |
| C5 | 이 대화에서 결론이 뭐였어? (what was the conclusion of this email conversation) | `mail-digest` | readMessages threadId | 1 | ✅ |
| C6 | 이번 주 메일 중에 마감 있는 것만 알려줘 (which emails of this week have a deadline) | `mail-digest` | findMail after, readMessages | 1 | ✅ |
| C7 | 휴가 동안 온 메일 정리해서 보고해줘 (report on the emails that came during my vacation) | `mail-digest` | findMail after before, listWaiting, readMessages | 1 | ✅ |
| C8 | 긴 메일 하나 세 줄로 줄여줘 (shorten this long email to three lines) | `mail-digest` | readMessages maxChars | 2 | ✅ |
| C9 | 영어 메일 한국어로 번역해서 알려줘 (translate this English email into Korean) | `mail-digest` | readMessages | 1 | ✅ |
| C10 | what did we agree on with Acme? | `mail-digest` | findMail, readMessages threadId | 1 | ✅ |
| C11 | 답장 안 온 사람들한테 다시 물어보게 목록 뽑아줘 (list the people who have not replied so I can ask them again) | `mail-digest` | listWaiting others, readMessages | 1 | ✅ |
| C12 | 누가 나한테 메일을 제일 많이 보내? (who sends me the most email) | `mail-cleanup` | listSenders | 1 | ✅ |
| C13 | 오늘 메일 브리핑해줘 (brief me on today's email) | `mail-digest` | `F box=inbox after=-1d n=30 r=10` | 1 | ✅ |
| C14 | 아침 메일 브리핑 (morning email briefing) | `mail-digest` | `F box=inbox after=-1d n=30 r=10` | 1 | ✅ |
| C15 | 이번 주 메일 요약 (summarize this week's email) | `mail-digest` | `F box=inbox after=-7d n=50 r=10` | 1 | ✅ |
| C16 | 지난주 메일 중에 중요한 것만 (only the important emails of last week) | `mail-digest` | `F box=inbox after=-14d before=-7d n=50 r=10` | 1 | ✅ |
| C17 | 어제 메일 세 줄 요약 (yesterday's emails in three lines) | `mail-digest` | `F box=inbox after=-2d before=-1d r=10` | 2 | ✅ |
| C18 | 안 읽은 메일 다 요약해줘 (summarize all my unread emails) | `mail-digest` | `F box=inbox unread n=50 r=10` | 2 | ✅ |
| C19 | 메일함에 쌓인 거 뭔지 대충 알려줘 (roughly what has piled up in my inbox) | `mail-digest`, `mail-cleanup` | `F box=inbox n=50 > S days=30` | 2 | ✅ |
| C20 | 이 메일 핵심만 (just the main point of this email) | `mail-digest` | `F box=inbox n=1 r=1` | 1 | ✅ |
| C21 | 이 메일이 나한테 뭘 하라는 거야? (what does this email want me to do) | `mail-digest` | `F box=inbox n=1 r=1` | 1 | ✅ |
| C22 | what does this person want from me? (what does the sender of this email want from me) | `mail-digest` | `F from=$person n=1 r=1` | 1 | ✅ |
| C23 | 답장해야 되는 메일만 골라줘 (pick only the emails I must answer) | `mail-digest` | `W me` | 1 | ✅ |
| C24 | 답장 급한 순서대로 정리해줘 (sort the emails I must answer by how urgent they are) | `mail-digest` | `W me r=10` | 1 | ✅ |
| C25 | 오늘 안에 답해야 하는 메일 (emails I have to answer today) | `mail-digest` | `W me days=7 r=5` | 1 | ✅ |
| C26 | 일주일 넘게 답 못 한 메일 (emails I have not answered for more than a week) | `mail-digest` | `W me older=7` | 2 | ✅ |
| C27 | 한 달 안에 답 안 한 고객 메일 (customer emails of the last month I have not answered) | `mail-digest` | `W me days=30` | 1 | ✅ |
| C28 | 처음 연락한 사람 중에 답 안 한 거 (people who wrote for the first time and got no answer from me) | `mail-digest` | `W me everyone` | 1 | ✅ |
| C29 | 모르는 사람한테 온 문의 있어? (are there inquiries by email from people I do not know) | `mail-digest` | `W me everyone days=14 r=5` | 1 | ✅ |
| C30 | 내가 놓친 메일 있어? (did I miss any email) | `mail-digest` | `W me r=5` | 3 | ✅ |
| C31 | who's waiting on me? (who is waiting for an email answer from me) | `mail-digest` | `W me` | 1 | ✅ |
| C32 | 내가 답 기다리는 메일 (emails I am waiting for an answer to) | `mail-digest` | `W others` | 1 | ✅ |
| C33 | 샘한테 보낸 메일 답 왔어? (did Sam answer the email I sent) | `mail-digest`, `inspect-inbox`, `find-email` | `W others > F from=$person n=3` | 1 | ✅ |
| C34 | 견적 보낸 데서 아직 답 없는 곳 (who has not answered the quote I emailed) | `mail-digest` | `W others days=60 r=5` | 1 | ✅ |
| C35 | 3일 지나도 답 없는 메일 (emails I sent that got no answer after three days) | `mail-digest` | `W others older=3` | 2 | ✅ |
| C36 | 2주 넘게 답 없는 사람들 (people who have not answered my email for over two weeks) | `mail-digest` | `W others older=14 days=90` | 1 | ✅ |
| C37 | follow-ups I owe (which email follow-ups do I owe) | `mail-digest` | `W me` | 1 | ✅ |
| C38 | which conversations went quiet? (which email conversations went quiet) | `mail-digest` | `W others older=7 days=60` | 1 | ✅ |
| C39 | 회의 관련해서 정해진 날짜 뭐야? (which date was agreed for the meeting in the emails) | `mail-digest` | `F w=meeting r=5` | 1 | ✅ |
| C40 | 샘하고 마지막에 어떻게 정리됐지 (how did it end between Sam and me in our emails) | `mail-digest` | `F from=$person n=1 > RT` | 1 | ✅ |
| C41 | 누가 뭐 하기로 했는지 메일에서 정리해줘 (from the emails list who agreed to do what) | `mail-digest`, `mail-to-work` | `F w=$word n=5 > RT` | 1 | ✅ |
| C42 | 이 스레드 처음부터 정리해줘 (sum up this email thread from the beginning) | `mail-digest` | `F box=inbox n=1 > RT` | 1 | ✅ |
| C43 | 길게 주고받은 메일 시간순으로 정리 (put this long email exchange in order of time) | `mail-digest` | `F from=$person n=1 > RT` | 2 | ✅ |
| C44 | 가격이 어떻게 바뀌어 왔는지 메일에서 봐줘 (see from the emails how the price has changed) | `mail-digest` | `F w=price n=20 r=10` | 2 | ✅ |
| C45 | 처음 제안하고 지금 제안이 뭐가 달라? (how does the current offer differ from the first one in the emails) | `mail-digest` | `F w=offer n=10 r=5` | 1 | ✅ |
| C46 | 이 메일에 숨은 조건 있어? (are there hidden conditions in this email) | `mail-digest` | `F box=inbox n=1 r=1` | 1 | ✅ |
| C47 | 이 메일 말투가 화난 거야? (does this email sound angry) | `mail-digest` | `F from=$person n=1 r=1` | 1 | ✅ |
| C48 | 이 메일 무슨 뜻인지 쉽게 설명해줘 (explain in simple words what this email means) | `mail-digest` | `F box=inbox n=1 r=1` | 1 | ✅ |
| C49 | 법률 용어 많은 메일인데 풀어서 설명해줘 (this email is full of legal terms, explain it) | `mail-digest` | `F w=terms n=1 r=1` | 1 | ✅ |
| C50 | 독일어 메일 번역 (translate this German email) | `mail-digest` | `F n=1 r=1` | 1 | ✅ |
| C51 | translate this Korean email to English | `mail-digest` | `F n=1 r=1` | 1 | ✅ |
| C52 | 일본 거래처 메일 한국어로 요약 (summarize the email from the Japanese supplier in Korean) | `mail-digest` | `F from=$company n=1 r=1` | 1 | ✅ |
| C53 | 번역하고 답장해야 하는지도 알려줘 (translate this email and tell me whether I need to answer) | `mail-digest` | `F box=inbox n=1 r=1` | 1 | ✅ |
| C54 | 마감일 있는 메일 날짜순으로 (emails with a deadline in order of date) | `mail-digest` | `F w=deadline n=20 r=10` | 2 | ✅ |
| C55 | 내일까지인 거 있어? 메일에서 (is anything in my email due tomorrow) | `mail-digest` | `F box=inbox after=-14d n=30 r=10` | 1 | ✅ |
| C56 | 이번 달에 돈 내야 하는 메일 (emails about payments due this month) | `mail-digest`, `mail-to-work` | `F w=due after=-30d r=10` | 1 | ✅ |
| C57 | 갱신 다가오는 구독 메일로 확인해줘 (check my emails for subscriptions that renew soon) | `mail-digest`, `mail-to-work`, `find-email` | `F w=renew after=-60d r=10` | 6 | ✅ |
| C58 | 행사 일정 메일에서 뽑아줘 (get the event dates from my emails) | `mail-digest`, `mail-to-work` | `F w=event n=20 r=10` | 1 | ✅ |
| C59 | 이번 주 회의 뭐 있는지 메일로 알려줘 (which meetings do I have this week according to my emails) | `mail-digest`, `mail-to-work` | `F w=meeting after=-14d r=10` | 1 | ✅ |
| C60 | 출장 관련 메일 요약해줘 (summarize the emails about my business trip) | `mail-digest` | `F w=trip r=5` | 1 | ✅ |
| C61 | 이 고객이랑 있었던 일 요약해줘 (summarize my email history with this customer) | `mail-digest` | `F from=$person n=20 r=10` | 2 | ✅ |
| C62 | 회의 들어가기 전에 이 사람 메일 히스토리 브리핑 (before the meeting brief me on my emails with this person) | `mail-digest` | `F from=$person n=10 r=10 > F to=$person n=10` | 1 | ✅ |
| C63 | 내가 약속한 거 뭐 있어? 보낸 메일에서 (what have I promised in the emails I sent) | `mail-digest` | `F box=sent after=-14d n=20 r=10` | 1 | ✅ |
| C64 | 지난주에 내가 뭐라고 답했지? (what did I answer in my emails last week) | `mail-digest`, `find-email` | `F box=sent after=-14d before=-7d r=10` | 1 | ✅ |
| C65 | 오늘 내가 보낸 메일 정리해줘 (sum up the emails I sent today) | `mail-digest` | `F box=sent after=-1d r=10` | 1 | ✅· |
| C66 | 일일 업무 보고에 쓸 메일 요약 (an email summary for my daily report) | `mail-digest` | `F after=-1d n=30 r=10` | 1 | ✅ |
| C67 | 주간 보고용으로 이번 주 고객 메일 정리 (this week's customer emails for the weekly report) | `mail-digest`, `mail-to-work` | `F box=inbox after=-7d n=50 r=10` | 1 | ✅ |
| C68 | 메일이 평소보다 많이 왔어? (did I get more email than usual) | `mail-digest`, `mail-cleanup` | `TS` | 3 | ⏳ |
| C69 | 하루에 메일 몇 통 받아 평균? (how many emails a day do I get on average) | `mail-digest`, `mail-cleanup` | `TS` | 1 | ⏳ |
| C70 | 무슨 요일에 메일이 많이 와? (on which weekday do I get the most email) | `mail-digest`, `mail-to-work` | `TS` | 1 | ⏳ |
| C71 | summarize this newsletter (summarize this newsletter email) | `mail-digest` | `F from=$news n=1 r=1` | 1 | ✅ |
| C72 | 뉴스레터 온 것 중에 볼 만한 거 (which newsletter emails are worth reading) | `mail-digest` | `S cat=newsletter > F from=$news r=3` | 1 | ✅ |
| C73 | 뉴스레터들 하나로 합쳐서 요약 (one summary of all my newsletter emails) | `mail-digest` | `S cat=newsletter > F from=$news r=5` | 1 | ✅ |
| C74 | 업계 소식 메일에서 AI 관련만 (from the industry news emails only what is about AI) | `mail-digest` | `F w=AI after=-7d r=10` | 1 | ✅ |
| C75 | 지난 한 달 서버 알림 요약 (summarize last month's server alert emails) | `mail-digest`, `mail-to-work` | `F w=alert after=-30d n=50 r=5` | 1 | ✅ |
| C76 | 오류 알림 메일 중에 진짜 문제인 거 (which error alert emails are a real problem) | `mail-digest`, `mail-to-work` | `F w=error after=-14d n=30 r=10` | 2 | ✅ |
| C77 | 결제 실패 메일 있었어? 뭐가 문제래 (was there a payment failed email and what is the problem) | `mail-digest`, `find-email` | `F w='payment failed' r=3` | 2 | ✅ |
| C78 | 보안 관련 메일 온 거 다 확인해줘 (check all the security emails I got) | `mail-digest`, `mail-trouble` | `F w=security after=-30d r=10` | 2 | ✅ |
| C79 | 한 줄씩만 요약해서 목록으로 (one line for each email as a list) | `mail-digest` | `F box=inbox n=10 r=10` | 6 | ✅ |
| C80 | 사람이 직접 쓴 메일만 요약 (summarize only the emails written by a person) | `mail-digest` | `W me everyone days=7 r=10` | 1 | ✅ |
| C81 | 광고 빼고 요약해줘 (summarize my emails without the ads) | `mail-digest` | `F box=inbox after=-2d n=30 r=10` | 1 | ✅ |
| C82 | 회사 계정만 요약 (summarize only my work email) | `mail-digest` | `F box=inbox acct=$work after=-7d r=10` | 1 | ✅ |
| C83 | 두 계정 합쳐서 브리핑해줘 (one email briefing for both accounts) | `mail-digest` | `F box=inbox after=-1d n=30 r=10` | 1 | ✅ |
| C84 | 회의 중이었는데 그동안 온 거 요약 (I was in a meeting, summarize the emails that came meanwhile) | `mail-digest` | `F box=inbox after=-1d r=5` | 1 | ✅ |
| C85 | 2주 휴가 다녀왔어. 급한 거부터 (I was away for two weeks, the urgent emails first) | `mail-digest` | `F box=inbox after=-14d n=50 > W me days=14 r=10` | 1 | ✅ |
| C86 | 출산휴가 석 달 메일 정리 (sort out three months of email from my parental leave) | `mail-digest`, `mail-cleanup` | `F box=inbox after=-90d n=50 > W me days=90` | 1 | ✅ |
| C87 | 월요일 아침인데 뭐부터 답해야 해? (it is Monday morning, which email do I answer first) | `mail-digest` | `W me days=14 r=10` | 1 | ✅ |
| C88 | is anything on fire in my inbox? | `mail-digest`, `inspect-inbox` | `F box=inbox unread after=-2d r=10` | 1 | ✅ |
| C89 | give me the gist of the last 20 emails | `mail-digest` | `F box=inbox n=20 r=10` | 2 | ✅ |
| C90 | what did I miss while I was asleep? (what email did I miss while I was asleep) | `mail-digest`, `inspect-inbox` | `F box=inbox after=-1d r=10` | 2 | ✅ |
| C91 | summarize what Anna has been asking for (summarize what Anna has been asking for in her emails) | `mail-digest` | `F from=$person n=10 r=10` | 1 | ✅ |
| C92 | did anyone complain this week? (did anyone complain by email this week) | `mail-digest`, `find-email` | `F box=inbox after=-7d n=50 r=10` | 1 | ✅ |
| C93 | any good news in my mail today? | `mail-digest` | `F box=inbox after=-1d r=10` | 2 | ✅ |
| C94 | what are the open questions in this thread? (what are the open questions in this email thread) | `mail-digest` | `F from=$person n=1 > RT` | 1 | ✅ |
| C95 | list all decisions from the project mails (list all decisions from the project emails) | `mail-digest`, `mail-to-work` | `F w=$word n=20 r=10` | 1 | ✅ |
| C96 | who said yes and who said no to the invitation? (who said yes and who said no to the invitation by email) | `mail-digest`, `mail-to-work` | `F w=invitation n=20 r=10` | 1 | ✅ |
| C97 | 회식 참석한다고 답한 사람 (who answered by email that they come to the team dinner) | `mail-digest`, `mail-to-work`, `find-email` | `F w=dinner n=20 r=10` | 1 | ✅ |
| C98 | 투표 메일 답 집계해줘 (count the answers to my poll email) | `mail-digest`, `mail-to-work` | `F w=vote n=30 r=10` | 1 | ✅ |
| C99 | 메일로 온 의견 찬성 반대로 나눠줘 (split the opinions I got by email into for and against) | `mail-digest`, `mail-to-work` | `F w=opinion n=20 r=10` | 1 | ✅ |
| C100 | 이 메일 답장에 꼭 들어가야 할 내용 뭐야 (what must my answer to this email contain) | `mail-digest`, `compose-email` | `F box=inbox n=1 r=1` | 1 | ✅ |
| C101 | 질문이 몇 개야 이 메일에? (how many questions are in this email) | `mail-digest` | `F from=$person n=1 r=1` | 1 | ✅ |
| C102 | 이 메일 첨부까지 합쳐서 요약 (summarize this email together with its attachment) | `mail-digest`, `mail-attachments` | `F att n=1 r=1 > A` | 1 | ⏳ |
| C103 | 상대방이 내 질문에 다 답했어? (did they answer all the questions of my email) | `mail-digest` | `F from=$person n=1 > RT` | 1 | ✅ |
| C104 | 지난번에 이 문제 어떻게 해결했지? 메일에 있을 거야 (how did we solve this problem last time, it is in my email) | `mail-digest`, `find-email` | `F w=solved r=5` | 2 | ✅ |
| C105 | 협상 어디까지 왔어? (how far has the negotiation in the emails come) | `mail-digest` | `F w=offer n=5 > RT` | 1 | ✅ |
| C106 | 샘이 원하는 가격이 얼마래? (what price does Sam want according to the email) | `mail-digest`, `find-email` | `F from=$person w=price r=3` | 1 | ✅· |
| C107 | 이 제안 받아들일 만해? (is the offer in this email worth accepting) | `mail-digest` | `F w=offer n=1 r=1` | 1 | ✅ |
| C108 | 메일에 나온 숫자 맞는지 계산해봐 (check whether the numbers in this email add up) | `mail-digest` | `F w=total n=1 r=1` | 6 | ✅ |
| C109 | 통화하기 전에 볼 요점 다섯 개 (five points from the emails before I call them) | `mail-digest` | `F from=$person n=5 r=5` | 1 | ✅ |
| C110 | 이 메일 우리 팀한테 공유할 요약 써줘 (write a summary of this email for my team) | `mail-digest`, `compose-email` | `F box=inbox n=1 r=1` | 1 | ✅ |
| C111 | 요약해서 메신저에 붙여넣게 짧게 (summarize this email short enough for a chat message) | `mail-digest` | `F box=inbox n=1 r=1` | 1 | ✅ |
| C112 | 오늘 메일 요약 문서로 남겨줘 (save today's email summary as a document) | `mail-digest`, `mail-to-work` | `F box=inbox after=-1d r=10 > X:docs` | 1 | 🟡 |
| C113 | 매주 금요일에 주간 메일 요약해줘 (summarize the week's emails every Friday) | `mail-digest` | `F after=-7d n=50 r=10 > X:clock` | 1 | 🟡 |
| C114 | 메일 열 개 넘게 오면 요약해서 알려줘 (when more than ten emails have come, summarize them) | `mail-digest` | `F box=inbox unread n=20 r=10 > X:clock` | 1 | 🟡 |
| C115 | メールを要約して (summarize my emails) | `mail-digest` | `F box=inbox n=10 r=10` | 1 | ✅ |
| C116 | Fasse die E-Mails von heute zusammen (summarize today's emails) | `mail-digest` | `F box=inbox after=-1d r=10` | 1 | ✅ |
| C117 | Résume mes mails non lus (summarize my unread emails) | `mail-digest` | `F box=inbox unread r=10` | 2 | ✅ |
