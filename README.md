# Iliterate idiots, a book club by Sdoo & Ana

The book club's page: this year's reading list, who has finished what, and votes for the readers' choice months.

It's plain HTML, CSS and JavaScript. A Google Sheet stores the books, members, progress and votes.

## Connect the Google Sheet

1. Make a new Google Sheet. Under **File > Settings**, set the time zone you want vote deadlines to follow.
2. Open **Extensions > Apps Script**, delete what's there, and paste in all of `sheet/Code.gs`. Save.
3. Choose `setup` in the function menu and press **Run**. Approve the permissions. The sheet now has six new tabs.
4. Press **Deploy > New deployment**, choose **Web app**, set **Execute as** to *Me* and **Who has access** to *Anyone*, then deploy.
5. Copy the web app URL (it ends in `/exec`) into `API_URL` in `config.js`.

Keep the sheet itself private. The club passcode is in its **Settings** tab, where you can change it. Share the passcode in the WhatsApp group and don't commit it here.

If you change `Code.gs` later, use **Deploy > Manage deployments > Edit > New version** so the URL stays the same.

## Put it online

In the repo on GitHub: **Settings > Pages**, deploy from a branch, choose `main` and `/ (root)`.

## Running the club

- **Change a book:** edit the **Books** tab.
- **Move a vote:** change its **Vote opens** and **Vote closes** dates in the **Books** tab. People can suggest books any time before it closes.
- **Announce a winner:** type the winning book and author into that month's row in the **Books** tab. Ties are yours to break.
- **Remove a person, suggestion or vote:** delete its row.

The page is public, and the passcode is an honor system: anyone who has it can vote or tick books as any member.

## Changing the code

Browsers hold on to old copies of `styles.css`, `script.js` and `config.js` for a while. When you change any of them, raise the `?v=` number next to it in `index.html` so everyone gets the new one.
