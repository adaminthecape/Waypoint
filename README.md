# Waypoint

*A simple personal organizer for your notes, plans, and projects — with a friendly AI assistant to help you move things forward.*

> **Looking for the engineering details?**
> - **[Technical README](./TECH_README.md)** — Architecture overview, WebGPU inference, logit-level tool gating, speech pipeline, and security model.
> - **[Project Summary](./PROJECT_SUMMARY.md)** — Comprehensive system and codebase summary.

---

## 🎯 What it is

**Waypoint** is a digital notebook that keeps all your written work in one place.

Instead of a pile of loose notes and half-finished plans, everything gets organized into neat **categories** (like "Recipes," "Home improvement," or "Job search"), and every item inside them follows a clear path from *just an idea* to *done*.

Three simple ideas hold it all together:

| Idea | What it means for you |
| --- | --- |
| 🗂 **Organize by category** | Group your items however makes sense to you |
| 🚶 **Move through stages** | Every item has a life cycle, and the app tracks each step |
| 🤖 **Get AI help** | An assistant suggests next steps, adds checklists, sets reminders, and answers questions |

---

## 🗂 Categories — your shelves

A **category** is a kind of recurring work you do. Each one gets its own folder, its own notes, and its own AI helpers.

Examples you might set up:

- 🍳 **Recipes** — meals you want to try
- 💼 **Work projects** — tasks and goals
- 🌱 **Personal goals** — things you want to accomplish
- 🏠 **Home renovation** — projects around the house

You can also write a **template** for a category — a reusable starting structure that gets copied into every new item you create there.

---

## 🚦 Stages — every item's journey

Each item you add moves through a simple life cycle:

| Stage | What's happening |
| --- | --- |
| **Pending** 💡 | The idea is captured, nothing started yet |
| **Active** 🔨 | You're working on it |
| **Paused** ⏸️ | You've put it on hold |
| **Completed** ✅ | Finished, ready to close |
| **Archived** 📦 | Put away for good |

Every time an item moves to a new stage, the app **records what happened** — so you can always look back at the history of a task.

> 🛠 **Stages are customizable.** Add a "Review" step before "Completed," rename "Paused" to "On hold," or use just two stages ("started" → "completed"). The app tracks whatever you define.

---

## 🤖 The AI assistant

At each stage, an assistant looks at your item and offers help:

- 💡 **Starting something?** → it suggests next steps
- 🔨 **Working on it?** → it adds checklists and reminders
- ✅ **Wrapping up?** → it writes a quick summary of what went well
- 💬 **Ask questions** → "What's left to do?" or "Turn these notes into a shopping list"

The assistant is **a helper, not a boss.** It suggests ideas and makes changes based on your input.

You can open a **conversation** about any item:

- Add checklist items 📝
- Set reminders ⏰
- Ask it to make changes (add a section, update a list) ✍️
- See the full history of your conversations 💬

> ⚙️ **AI models are fully BYOK** — Bring Your Own Key, meaning you control which AI can see your data and when. Providers can be switched at will. You can use local models or cloud models, using any OpenAI-compatible API.

---

## ⏰ Reminders

You can attach reminders to individual items. The app **remembers** them and shows them when you ask.

> ⚠️ Reminders are **stored, not sent** — no alerts pop up. Think of it as a personal reminder list you check on your own time.

---

## 🍳 A quick example

Imagine a **"Recipes"** category:

1. 💡 **Capture** — you jot: *"Try making a lemon tart. Needs lemons, butter, flour."* → the app creates an item in **Pending**
2. 🔨 **Start** — you decide to make it, so you move it to **Active**. The assistant suggests a shopping list 🛒
3. 💬 **Chat** — you ask: *"Turn that into a checklist."* → it adds *"Buy lemons," "Melt butter," "Preheat oven"*
4. ✅ **Finish** — you bake it and mark it **Completed**. The app records the finish and closes the item.

Throughout, **every step is logged** in the item's timeline — you can always see what happened and when.

---

## ✨ What you can do with it

- 📊 **Track projects** from start to finish, with a clear record of where things stand
- 🪜 **Work through tasks step by step**, guided by stage-specific suggestions
- ⚡ **Capture ideas on the fly** — jot a note now, turn it into a full item later
- 🏠 **Keep everything in one place** — no other apps or accounts to manage
- 💬 **Chat about your work** — ask, get suggestions, and make changes without leaving the app
- 📄 **Use templates** — so every new item in a category starts the same way

---

## 🖥️ Three ways to use it

Waypoint isn't only a desktop app — you can meet it in several forms:

| Form | Who it's for |
| --- | --- |
| 🖥️ **Desktop & mobile app** (Windows/macOS/Android, graphical) | Most people — a visual dashboard for your workspaces, categories, and items, with optional cloud workspace sync |
| ⌨️ **Terminal interface** | Typists and CLI fans — everything happens in text-based screens |
| 📟 **Simple command-line tool** | Quick, scripted actions like creating or moving items |

---

## 📁 Where your files live

Everything is saved as **plain text files** in a folder you choose. That means:

- 📖 **Human-readable** — your work stays readable even if you stop using the app
- ✏️ **No special software needed** — you can open anything in a plain text editor
- 🔓 **No lock-in** — no proprietary format
- 🗂️ **Organized structure** — your items are neatly arranged in folders and categories for easy navigation, and you can point another AI at it to understand your work context without extra setup

---

## ⚠️ Important things to know

- 🤖 **Suggestions, not orders** — double-check important details before acting on advice
- ⏰ **Reminders are stored, not pushed** — you'll see them in the app, nothing pings you
- 📄 **Text only for now** — items hold written text, no attached files
- 🗑️ **Delete with confirmation** — items can be removed from their task overview page when you no longer need them
- 🔑 **You control your data** — all your work stays in your chosen folder, and you decide which AI models can access it and when, giving you full ownership and privacy over your information. This app does **NOT** log or transmit your data externally, for any reason, except for when you explicitly configure it to do so with a chosen AI model or service.

Always back up your data to prevent accidental loss. The app is intended to allow you to manage your files as you see fit, giving you full control over your workspace and its contents.

---

## 🎁 Bonus extras

A few capabilities sit outside the core organizer:

- 🎤 **Voice input** — speak your notes instead of typing them
- 🔊 **Spoken output** — have the app read results back to you
- ☁️ **Cloud workspace server** — host a workspace remotely and connect from desktop or Android

---

## 📚 Further Reading

- **[Technical README](./TECH_README.md)** — Engineering highlights, architecture, WebGPU LLM & speech pipelines, and tech stack.
- **[Project Summary](./PROJECT_SUMMARY.md)** — Detailed overview of the project structure and capabilities.
- **[Changelog](./CHANGELOG.md)** & **[Versioning Policy](./docs/versioning.md)** — Waypoint adheres to [Semantic Versioning 2.0.0](https://semver.org/).

---

## 🏁 That's it!

Whether you're tracking recipes, work projects, or personal goals, **Waypoint** is here to help you stay organized — with a friendly AI assistant walking you through each step. 🧭