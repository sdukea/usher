# My 10x Solution: Usher

**Syon Duke Abraham** · Backend AI Engineering

- Code: https://github.com/sdukea/usher
- Live: https://use-usher.vercel.app

## 1. What is the problem you are solving?

A small business gets every kind of message in one place. A bakery's contact form brings cake orders, complaints and questions about opening hours. Someone has to read each one and pass it to the right person, and an unhappy customer can wait behind ten ordinary questions.

Simple keyword rules don't solve this. "The cake arrived in pieces" is a complaint, but it never uses the word "complaint". Handing everything to an AI chatbot creates a new problem: when it sends a message to the wrong person, nobody can see why.

**Who has this problem:** small teams that share one inbox and have no developer to build something for them.

**My 10x claim:** setting up your own message sorting takes one sentence instead of a software project, and you can see the reason for every result.

**What I chose not to build:** Usher doesn't reply to customers. It only decides who should read each message.

## 2. How did you implement your solution?

You describe how you sort messages:

> I run a bakery. Send cake orders to Maria, complaints to me and everything else to Tom.

Usher turns that into a small flowchart of yes/no questions. When a message arrives, the AI answers one question at a time, and ordinary code follows the matching arrow until the message reaches a person. Connected to Slack, it posts the message there with the questions and answers that led to it.

The main idea is that **the AI answers and the code decides.** The AI can only say YES or NO. Anything else is asked again, never guessed. So if a message goes to the wrong place, you can find the exact question that went wrong and rewrite it.

What happens to one message:

1. The API checks the message, saves it and replies straight away with `202 Accepted`.
2. A background job asks the questions one by one and saves each answer.
3. If the AI fails, only that question is tried again, up to 3 times in total.
4. If it still fails, a message from the contact form goes to Slack anyway, marked "Needs a person". I would rather have someone sort it by hand than lose a customer's message.

### The concepts I used

| Concept | How Usher uses it |
|---------|-------------------|
| **API endpoints** | Start a run, read it, retry it, draw a flow, sort an inbox and receive form messages |
| **Database** | Runs, connections, daily limits and the cost log are kept in Postgres |
| **Background jobs** | Inngest runs each question as its own saved step |
| **LLM integration** | Short yes/no questions, checked answers, and a log of the tokens each call used |
| **Rate limits** (swap) | 20 questions a day for each visitor and 90 in total |
| **Deployment** (swap) | Live on free plans: Vercel, Neon, Inngest and Groq |

**Why I swapped authentication:** I wanted people to try Usher without making an account. A private cookie keeps each visitor's history separate, and daily limits stop one person from using up the free AI plan.

**Why I swapped reporting:** a PDF or email report would arrive too late for an unhappy customer. Usher posts each message in Slack as soon as it's sorted.

### Steps to run it

You need Node.js 22 or newer. In a copy of the repository:

```bash
npm install
npm run demo
```

Open http://localhost:3000 and follow the 5-minute tour in the README. It needs no key, because the demo replays AI answers I saved earlier. With your own model set up, it sorts your own messages too.

### What I learned

My favourite bug was in the daily limits. Messages and questions were counted under the same name, so each message also used up a question, and a contact form sorted only 6 messages a day. Each limit had its own test and both passed, but no test used them together. Now one does.

### What it can't do yet

- There are no logins, so clearing your cookies loses your history.
- A contact form with two questions sorts about 10 messages a day on the free plan. After that, messages still arrive unsorted, up to 50 a day.
- The AI can misunderstand a question, so try a flow with your own messages before you trust it.

### Where it came from

Usher started as my BE-09 assignment, an editor for people who want to build AI decision flows by hand. The capstone version is for someone who just wants their inbox sorted. To get there, I added:

- flows drawn from one sentence
- sorting a whole inbox at once
- a contact form that posts to Slack
- share links, private history and daily limits
- a cost log and a demo that runs without an AI model
- the live site
