# Making an episode on the free Claude plan

## Set up once (about 5 minutes)

1. Go to claude.ai and make a new Project called "CorruptedBit".
2. Open `project-instructions.txt`, copy all of it, and paste it into the Project's instructions.
3. Upload `episode-guide.md` and `example-episode.js` to the Project's files.

## For each episode

1. In that Project, start a new chat and type: **Make an episode about** (your topic).
2. Record the voiceover Claude gives you.
3. In the `episodes` folder, make a new folder, such as `ep009`. Put your recording in it.
4. Copy Claude's code into Notepad and save it in that folder as `episode.js`. In "Save as type", choose "All files".
5. Drag the folder onto **Make Episode.bat**, in `studio\maker`.

Your computer makes the video. A player and a report open when it's done.

- **If the report says FIX:** paste the report into the same chat. Save Claude's new code over `episode.js` and drag the folder again.
- **If something looks wrong:** pause the player there, press the matching button, and paste the notes into the chat.
- **For a closer check:** attach `review-story.png` and `review-motion.png` to the chat.

When nothing needs fixing, the video is saved to `Videos\CorruptedBit`.

## Saving your free messages

- Start a new chat for each episode. Long chats use up the limit faster.
- Send all your notes in one message.
- Drawing, timing, checking and rendering happen on your computer and don't use any messages.
