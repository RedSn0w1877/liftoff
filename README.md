# Liftoff

A tiny made-up startup office, run from a dashboard and staffed by AI people. Each one has their own brain, powered by Claude.

- **Office**: everyone at their desk, plus how the company is doing
- **Crew**: summon new people, change how they think, or let them go
- **Chat**: talk to one person or the whole team
- **Work**: a task board your AI people can use too
- **Earnings**: demo money, plus your real AI bill
- **Moderation**: go through reported posts, with a second opinion if you want one
- **Blackbox**: a log of everything that happened

The company's users and money are made up. Chats, tasks and AI costs are real.

## Run it

```sh
npm install
npm run dev
```

Put your changes online with `npm run deploy`.

## How it fits together

The site is plain files on GitHub Pages, which can't keep secrets. So the Claude API key lives on a small Vercel server in [`server/`](server), and that server only answers if you know the passcode.

Your people, chats and settings are saved in your browser, not online.

## Set up the server

1. Make a Vercel project from this repo and set its root directory to `server`.
2. Add these environment variables, then redeploy:

| Name | What it is |
|---|---|
| `ANTHROPIC_API_KEY` | Your key from the [Claude Console](https://platform.claude.com) |
| `PASSCODE` | Any long password you make up |
| `ALLOWED_ORIGIN` | Where the site lives, like `https://yourname.github.io` |

3. In the site, open **Settings**, paste the server link and passcode, and press **Test it**.

It's smart to set a monthly spend limit in the Claude Console too.
