**Visualize, explore and learn in a new way, with OpenGhost.**

![OpenGhost explaining how a database index works, with a scheme and a chart in the chat](images/readme-hero.webp)

# OpenGhost

[![Discord](https://img.shields.io/badge/Discord-join%20the%20server-5865F2?logo=discord&logoColor=white)](https://discord.gg/FPfeqjEDNA) [![Website](https://img.shields.io/badge/Website-try%20it%20in%20your%20browser-171717)](https://openghost.tech/)

**v2.0.0**

[Windows version 2.0.0](https://github.com/ANDRETRIPOL/OpenGhost/releases/download/v2.0.0/OpenGhost-2.0.0-Setup.exe)

[Linux version 2.0.0](https://github.com/ANDRETRIPOL/OpenGhost/releases/download/v2.0.0/OpenGhost-2.0.0-linux.tar.gz)

[macOS version 2.0.0](https://github.com/ANDRETRIPOL/OpenGhost/releases/download/v2.0.0/OpenGhost-2.0.0-mac.dmg)

What's new:
- **Speak instead of typing:** press the microphone and talk. Nine languages, no internet needed, and your voice stays on your computer.
- **Artifacts:** every page, document, table and picture the agent has made, from all your chats, in one place.
- **The files of a chat:** a button at the top shows what the agent made there and what you sent.
- **An agent that writes to the point:** what it found and what it decided, not every step it takes.
- **Out of beta, with a new license:** free for any use, while the code is for noncommercial purposes only.

The whole list is in the [release notes](https://github.com/ANDRETRIPOL/OpenGhost/releases/tag/v2.0.0).

Older versions are on the [Releases](https://github.com/ANDRETRIPOL/OpenGhost/releases) page.

Try the app in your browser, with no install, on [the website](https://openghost.tech/).

OpenGhost is a desktop agent for Windows, macOS and Linux. It runs commands, edits files, keeps git and works on the web in a browser of its own. And it shows what it explains: charts, schemes, photos and videos stand next to the text.

## An agent built for visualization

OpenGhost is an agent built for visualization. When something is better shown than told, the answer comes with a drawing beside it, and the whole app is made so that reading and working with documents feels comfortable. A new chat needs no folder: type, and it goes to Chats at the top of the list, with a folder of its own for the files the agent makes. A chat about a project still lives in that project's folder.

## Written from scratch

Nothing in OpenGhost is assembled from ready parts. There is no UI framework inside, no Markdown library, no Mermaid, no chart library and no agent framework. Every part is our own code:

- **The agent.** The loop, the tools (commands, files, git, web search, pages, PDFs, video frames), the approval cards and the three permission modes.
- **The drawing engine.** It reads what a model writes, lays it out and draws it: 43 kinds of drawings, from flowcharts and loss curves to a day of meals and the route of a trip. A drawing is live: it answers the pointer and can be edited where it stands.
- **The browser.** The agent sees a page as text with numbered elements, moves its own cursor, clicks, types and reads, in a browser panel it shares with you.
- **The text.** The Markdown renderer that draws a reply while it is still being written, the code highlighter and the math.
- **The interface.** Every control, its motion and its glass, in plain JavaScript and CSS.

The app stands on three things only: Electron, which gives it a window, Anthropic's official SDK, which talks to Claude, and ONNX Runtime with a tokenizer from Hugging Face, which run the small model that finds your chats by their meaning. The speech model that comes with the app is [TinyASR](https://github.com/dkaraush/tinyasr) by Telegram; the code that runs it is ours.

## It shows what it explains

Ask how something works, and the answer comes with drawings: the whole as a scheme, the curves the topic is known for as charts, the key numbers as tiles. The engine knows more than forty kinds of drawings, from a day of meals and the route of a trip to the charts of physics and other sciences. In the picture at the top, the way a query takes through an index is drawn as a scheme, and what it saves as a chart.

## A scheme with the detail in it

A block carries its name and a line about what happens in it. Stages stand in groups, and a process that repeats closes into a ring.

## Drawings made for the subject

Food, recipes, documents, matches, languages, PC builds, device settings and trips have drawings of their own. A day of meals is a ring of calories with protein, fat and carbs against the goal.

A trip is a route with its legs, and words to learn come with their sound and an example.

## Change the drawing where it stands

A drawing is not a finished picture. Open it and change the layout, the blocks and the arrows in a table, or edit its source. The drawing follows as you type.

## Photos and videos in the reply

When a thing is better seen than described, a dish, a place, a game, the agent looks for pictures and videos itself. Pictures stand in a stack to leaf through, each with the page it came from. A video is a card with its preview, name and length, and a click opens it in your browser.

## A plan that checks the work

Give the agent a goal with several parts and it makes a plan on its own. The steps stay at the top of the chat as it works, and each finished step says what showed it was done. The agent cannot finish while steps are still open.

Before a step closes, OpenGhost checks the work it can see: tests, builds or linters after code changes; documents read back and checked against the request; pages at phone and desktop sizes; and sources and quotations in research. If a check fails, the step stays open. When a step can only be accepted on the agent's word, a hollow tick makes that clear. These checks make it harder to claim work was done without evidence, though they cannot guarantee every result is right.

![The agent's plan, with completed, current and remaining steps](images/readme-plan.webp)

## A browser with its own cursor

OpenGhost has a built-in browser and drives it itself. It opens a page, moves its own cursor, clicks, types, and sees what is on the screen. The panel sits on the right of the chat. Close it and the agent still works.

## It works in your accounts

The browser panel is signed in where you are, so the agent works inside your own accounts and not only on open pages. A custom MCP server of ours gives it the control it needs over the sites it drives. One request can cover a whole round: open my Reddit account, tell me the view counts of my three most recent posts, then go through the comments and pull out the ones that matter, both the suggestions and the bugs people ran into.

![The agent checking a website in its own browser beside the chat](images/readme-browser.webp)

## Routines, without having to name them

Say "check this every morning", "remind me at 19:00" or "tell me when the price drops", and the agent understands that the task needs a routine and sets one up. A routine can run once or repeat, do the work while you are away, and tell you what it found. OpenGhost keeps running in the tray when its window is closed, so routines can run then too. They run while the app is running.

## Notes it keeps an eye on

For something to return to at a moment in your work together, say "when the design is done, remind me about the tests". The agent puts it in the notepad beside the chat and keeps it in mind. When that moment arrives, it brings the note up by itself and asks whether to deal with it now. It does not act on a note without your say. Notes wait for a moment in the conversation; timed, repeated or background tasks are routines.

## Memory for long work

OpenGhost combines several kinds of memory. Each chat has a private, dated record of its own: decisions, discoveries, preferences for the task and details worth keeping. A separate shared memory holds what matters across chats, such as who you are and how you like answers. The agent keeps these records as you work, and you can read, edit or switch off the shared memory in Settings. A project can have instructions of its own in an AGENTS.md file.

As a chat grows, OpenGhost compacts the conversation into a rolling summary while keeping the latest exchanges and the chat's private record. It builds on the previous summary instead of processing the entire chat again. Together, these layers are designed for work that continues for months without having to carry the whole conversation in the model's context. Important facts can still be missed, so check critical details.

## Skills

OpenGhost understands the open Agent Skills format. Send a link to a skill and add it after reviewing the card; the agent can then choose it when the work calls for it, or you can pick it yourself with /name. Skills are available from the sidebar and can be used across chats.

![A skill installation card, with its source, contents and an Add skill button](images/readme-skill.webp)

## Find or fork a chat

The magnifier, or Ctrl+K, opens a search in the middle of the chat. Type what you remember, and it looks at the names of the chats and inside them. What it finds opens at its place.

Search by meaning is switched on right there: a chat where you "took the late train back" is found by "driving home". The small model for it, [Granite Embedding 97M Multilingual R2](https://huggingface.co/ibm-granite/granite-embedding-97m-multilingual-r2), is downloaded once, 124 MB, and works on your computer. Nothing of your chats is sent anywhere, and a chat locked with a password is never read.

![Chat search showing the lines a word was found in](images/readme-search.webp)

To explore another direction, fork a conversation from any message or from its menu. The new chat continues from that point without changing the original; its notes, mini chat, folder and password come along.

A chat can also change its folder: carry it there by its row, or press "To folder…" in its menu. Only the chat goes; the files stay where they are, and its agent is told which folder it works in now.

## Quick chat, from anywhere

Press Alt+Space, or the combination you set in Settings, and a small chat comes up over whatever is on screen: first its message field, then the rest. It is a full agent, called from anywhere: ask, read the answer, press Esc. It picks its own model and effort, searches the web, and keeps its chats in the list with a bolt; the arrows in its head open the chat in the app. Give its agent a task and close it, and the agent goes on with the app out of the way: the chat is marked when the answer is there, and you never had to open OpenGhost. With nothing to do, a closed quick chat sleeps.

![The quick chat's window](images/readme-quick.webp)

## Mini chat, with an agent of its own

Open Mini chat over the conversation and ask the second question you have in mind. It floats: drag it by its head, pull the arc in its corner to resize it, and keep writing in the chat behind it. The agent inside is a full agent that sees the history of the main chat, and it works in parallel with the agent of the chat, in its own browser tab: the two coordinate and never get in each other's way, they only add to each other. Close a mini chat at work and its agent goes on by itself and finishes the task.

![Mini chat over a conversation](images/readme-mini.webp)

## What a chat costs

The button under the list of chats shows the service your chat uses, how much of its limit is gone and when it starts over; press it for the other services and the last seven days. Chat stats, in the plus menu, show what a chat has spent: the tokens of every reply, the share of each model, how much of it came from the cache and how full the context is. Compact chat, next to it, frees the context of a long conversation, and the app does the same by itself before the model's window fills.

## Speak instead of typing

Press the microphone and talk. The message field steps aside, your words gather above a ribbon that moves with your voice, and when you are done they fly into the field. Pause to think, go on, or throw it away. While the agent works, you can speak right in the message field.

The speech model comes with the app, so it works without the internet and nothing you say leaves your computer. It knows English, Russian, Ukrainian, French, German, Spanish, Italian, Portuguese and Chinese, and finds out the language by itself after you have named yours once.

![Words gathering over the ribbon while you speak](images/readme-voice.webp)

## Every file it made, in one place

Artifacts, in the sidebar, gather what the agent has made in all your chats: pages, documents, tables, pictures, sound and video, with the code kept apart. Each card shows the file itself, not an icon. Find one by its name or by its chat, open it, show it in its folder, or go to the message where it was made.

Every chat has its own list too: the button at the top shows what the agent made there and what you sent. A chat locked with a password keeps its files out of the common page.

![The Artifacts page with the files from all chats](images/readme-artifacts.webp)

## Show it a photo, a video, a PDF

Photos, videos and files attach from the plus menu or by a drop. A video comes in like a photo: a model that takes video gets the file itself, up to 20 MB, and with any other the agent watches it frame by frame. A PDF is read as text, and its pages with photos, charts, formulas or scans are looked at as pictures.

## Tell it once, for every chat

The app itself speaks English, Chinese, French, Italian, Portuguese, Russian and Ukrainian, and you choose the language in Settings, under General. There too you write how to answer and what to know about you, and add the files OpenGhost should always have at hand: notes, a style guide, a CV. Every chat gets them, and a long chat keeps them after it is compacted.

The memory is the other side of the same page: everything OpenGhost has remembered about you is there to read and to change, to add to or to remove, or to switch off.

![General settings with the language, instructions and files for every chat](images/readme-general.webp)

## A composer that helps you write

If you turn on next-message prediction, OpenGhost suggests a follow-up after a reply. Press Tab or the right arrow to put it in the message field, where you can change it before sending. Nothing is sent by itself. You can turn the feature off in Settings.

![Composer settings for predicting the next message](images/readme-composer.webp)

## Make it yours

Ghost, the app's own theme, light or dark with your computer; or plain light, dark and the system's; the size of the interface; the colour of your own messages, the ground of the chat and a texture over it, or a picture of yours, each theme keeping its own; and a living wallpaper under the sidebar. A new install begins in Ghost, and one press brings it back whole whatever you have tried.

![Appearance settings with the themes, message colours, chat backgrounds and textures](images/readme-appearance.webp)

## Three ways to let it act

Ask waits for approval before commands, file changes, and the web. Auto works inside the project folder and asks before a risky step. Full access does not ask.

## Pick your model

Choose from the models available through your connected providers. You can also connect a local model server such as Ollama, LM Studio or llama.cpp, or an OpenAI-compatible API. The models shown depend on what your provider or server offers.

![The model picker, showing the selected model and alternatives](images/readme-models.webp)

## The key stays on this computer

OpenGhost works with ChatGPT, OpenAI, Claude, Grok, DeepSeek and OpenRouter: sign in with your ChatGPT or Grok account, or connect OpenAI, Claude, xAI, DeepSeek and OpenRouter with an API key. xAI decides which plans work in other apps. Keys and sign-ins are stored only on your machine, encrypted by the operating system, and the list of models comes from each provider itself. Any chat can also be locked with a password: it is real encryption on your computer, not a lock screen.

## What OpenGhost counts

Since 1.6.3 the app tells its server how it is used, in sums only: the names of the models, how many tokens and requests went to them and at which hours, the version of the app and the system. The server adds the country and does not keep the address. That is all of it: no chats, no files, no keys, no names, and no id, so nobody can be told from anybody else, us included. A model on your own computer or behind your own address is counted without its name.

It is there to know how many people use OpenGhost and with which models, and to talk with model providers on the users' behalf. Settings, General, at the very bottom, switches it off, and what was not sent yet is thrown away. Both ends are in this repository: [what is sent](desktop/telemetry.js) and [what is kept](server/stats).

## It opens with the ghost

The app starts on its own screen: one of seven sentences about an idea, a model and a ghost. The marks between its words fly into the ghost, it takes its name and flies into the chat.

## Build it yourself

The same code runs on Windows, macOS and Linux. You need Node.js 22 or newer.

```
npm ci
npm start
```

`npm start` runs the app straight from the code. To make an installer, run the command for your system on that system:

- Windows: `npm run dist` makes `dist/OpenGhost-<version>-Setup.exe`
- macOS: `npm run dist:mac` makes `dist/OpenGhost-<version>-mac.dmg`
- Linux: `npm run dist:linux` makes `dist/OpenGhost-<version>-linux.tar.gz`

No Mac or Linux machine at hand? A fork can build both on GitHub: turn on Actions, open Build and press Run workflow. The files appear on the page of that run.

## License

OpenGhost is free for any use, your work included, and what you make with it is yours. From 2.0.0 on, these are the rules for its code and its design:

- **The code** may be read, changed and used in parts, for noncommercial purposes only. Nobody may sell OpenGhost or a product made of it.
- **The design, the name and the logo** are not free to take. Anything based on OpenGhost that you publish needs a design, a name and a logo of its own; a new name on our design is not enough.
- **A copy for yourself** may keep our design, as long as you do not publish it or hand it on.

The whole text is in [LICENSE](LICENSE): the PolyForm Noncommercial License for the code, and our own terms for the app and the design. Versions up to 1.6.5 stay under the MIT License. If you need something the license does not allow, write to openghostagent@gmail.com.

## Support the project

OpenGhost is free. Testing it on real models costs money for every release, and sponsorship pays for exactly that: API time and the work on new versions. If the app is useful to you, you can [sponsor it on GitHub](https://github.com/sponsors/ANDRETRIPOL).

## Thanks

[@kodachromez](https://github.com/kodachromez) found eight real bugs in a single report, and [@Bruno8R](https://github.com/Bruno8R) noticed that API keys were kept in plain text. All of it is fixed in v1.2.0. @kodachromez then went through 1.3.0 and found where the browser could not be stopped and where a tab hung: fixed in v1.4.0. Thank you both.

Thanks also to everyone who sent a pull request, taken or not: [@mike13kohler](https://github.com/mike13kohler), [@OussemaHarrabi](https://github.com/OussemaHarrabi), [@anupamme](https://github.com/anupamme), [@onlinegill](https://github.com/onlinegill), [@abdulwalidal](https://github.com/abdulwalidal), [@scadavide55](https://github.com/scadavide55), [@giveen](https://github.com/giveen), [@howdeploy](https://github.com/howdeploy), [@Refold3547](https://github.com/Refold3547), whose long comparison led to native Office files, [@SlyWater](https://github.com/SlyWater), [@omdecku](https://github.com/omdecku), [@MonteNegroX](https://github.com/MonteNegroX), [@skytale-bot](https://github.com/skytale-bot), and [@lohrynn](https://github.com/lohrynn), who also found where the quick chat's shadow was cut off by the edge of its window and where glass maps were drawn for buttons that no longer use them. Reading someone else's code and writing up what is wrong in it takes time, and it is what moves this app forward.

## Building on OpenGhost

If you are working on a project that works with OpenGhost and uses "openghost" as part of its name, for example "openghost-dashboard" or "openghost-mobile", please add a note to your README to clarify that it is not built by the OpenGhost author and is not affiliated with him in any way. A changed copy of OpenGhost itself needs a name and a design of its own, see [License](#license).
