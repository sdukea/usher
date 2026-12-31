import { exampleGraph, type Graph } from "@/lib/graph";

export type Template = { id: string; name: string; graph: Graph; messages: string[] };

type Branch = { question: string; yes: string; no: string };

function twoLevels(question: string, yes: Branch, no: Branch): Graph {
  const texts: Record<string, string> = {
    support: question,
    urgent: yes.question,
    buying: no.question,
    "on-call": yes.yes,
    queue: yes.no,
    sales: no.yes,
    ignore: no.no,
  };
  return { ...exampleGraph, nodes: exampleGraph.nodes.map((node) => ({ ...node, text: texts[node.id] })) };
}

export const templates: Template[] = [
  {
    id: "support",
    name: "Support inbox",
    graph: exampleGraph,
    messages: [
      "Hi, the app keeps logging me out and I can't finish my report. Please help!",
      "Could you help me change my profile picture? No rush.",
      "We'd like to buy 20 licences. What does it cost?",
      "I can't open any of my files and my deadline is at 5pm.",
      "Can you show me how to share a file with my team?",
      "Do you have a plan for schools? We want to sign up 200 students.",
      "You have won a free cruise! Click here to claim it.",
      "Thanks for the lovely chat at the conference yesterday.",
    ],
  },
  {
    id: "leads",
    name: "Sales leads",
    graph: twoLevels(
      "Is the sender interested in buying from us?",
      { question: "Do they mention a budget or a deadline?", yes: "Call today", no: "Send pricing" },
      { question: "Are they trying to sell us something?", yes: "Decline politely", no: "General inbox" },
    ),
    messages: [
      "We need a new booking system by March and have $5,000 set aside. Can we talk?",
      "Your product looks great. Could you send me your prices?",
      "Our agency can get you to the top of Google. Want a free quote?",
      "We want to start next month. Our budget is about $800.",
      "How much would it cost for a team of 12?",
      "I sell office chairs. Shall I send you our catalogue?",
      "Are you hiring designers at the moment?",
      "Do you offer a free trial? We're thinking about switching to you.",
    ],
  },
  {
    id: "refunds",
    name: "Refund requests",
    graph: twoLevels(
      "Is the customer asking for their money back?",
      { question: "Do they say the item was damaged, wrong or never arrived?", yes: "Refund: priority", no: "Refund: check policy" },
      { question: "Are they asking where their order is?", yes: "Track the order", no: "General support" },
    ),
    messages: [
      "The mug arrived in pieces. I'd like a refund, please.",
      "I changed my mind about the jacket. Can I get my money back?",
      "I ordered last Monday. When will my parcel get here?",
      "You sent me a blue lamp but I ordered green. Please refund me.",
      "It has been three weeks and nothing came. I want my money back.",
      "The tracking page hasn't changed for four days. Where is my order?",
      "Do these boots come in a size 43?",
      "I'd like to return this scarf for a refund. It just isn't my style.",
    ],
  },
  {
    id: "bugs",
    name: "Bug reports",
    graph: twoLevels(
      "Is the sender reporting a problem with the product?",
      { question: "Does it say that data was lost or that nobody can use the product?", yes: "Fix now", no: "Bug backlog" },
      { question: "Does it ask for a new feature?", yes: "Feature ideas", no: "Reply and close" },
    ),
    messages: [
      "After today's update all our saved projects are gone!",
      "The save button is slightly cut off on my phone.",
      "It would be great if you added a dark mode.",
      "Nobody in our office can log in since this morning.",
      "The date shows up in the wrong format on the invoice page.",
      "Could you add a way to export to Excel?",
      "Just wanted to say the new design looks great!",
      "The search box is slow when I type fast.",
    ],
  },
];
