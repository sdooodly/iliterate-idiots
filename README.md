# Iliterate idiots, a book club by Sdoo & Ana

The book club's page: this year's reading list, who has finished what, and votes for the readers' choice months.

It's plain HTML, CSS and JavaScript. A Google Sheet stores the books, members, progress and votes.

## Connect the Google Sheet

1. Make a new Google Sheet. Under **File > Settings**, set the time zone you want vote deadlines to follow.
2. Open **Extensions > Apps Script**, delete what's there, and paste in all of `sheet/Code.gs`. Save.
3. Choose `setup` in the function menu and press **Run**. Approve the permissions. The sheet now has five new tabs.
4. Press **Deploy > New deployment**, choose **Web app**, set **Execute as** to *Me* and **Who has access** to *Anyone*, then deploy.
5. Copy the web app URL (it ends in `/exec`) into `API_URL` in `config.js`.

Keep the sheet private. It holds everyone's personal links.

## Add members

1. In the **Members** tab, type one first name per row. Leave the other columns empty.
2. Reload the sheet, then choose **Book club > Make personal links** in the menu. (If the menu isn't there, run `makeLinks` in Apps Script.)
3. Send each person their own link in a private message, never in the group. Opening it once signs them in on that device.

If a link gets out, clear that person's **Key** cell and make links again. The old one stops working. Don't rename someone mid-year, because their ticks and votes are stored under their name.

If you change `Code.gs` later, use **Deploy > Manage deployments > Edit > New version** so the URL stays the same.

## Post updates to WhatsApp

Members can post their own news: after ticking a book, they get a **Tell the WhatsApp group** button. It's optional.

Type `yes` in the **Organizer** column of the **Members** tab for whoever posts to the group. When they open the site with their own link, a **WhatsApp update** panel lists everything ticked since the last post. Press **Open in WhatsApp**, choose the group and send, then press **Mark as posted**. Organizers share one list, so only one of them needs to do it.

## Put it online

In the repo on GitHub: **Settings > Pages**, deploy from a branch, choose `main` and `/ (root)`.

## Running the club

- **Change a book:** edit the **Books** tab.
- **Move a vote:** change its **Vote opens** and **Vote closes** dates in the **Books** tab. People can suggest books any time before it closes.
- **Announce a winner:** type the winning book and author into that month's row in the **Books** tab. Ties are yours to break.
- **Remove a person, suggestion or vote:** delete its row.

Anyone can see the reading list. Names, progress, suggestions and votes only show to people with a personal link. A link works like a password, so whoever has it can act as that member.

## Changing the code

Browsers hold on to old copies of `styles.css`, `script.js` and `config.js` for a while. When you change any of them, raise the `?v=` number next to it in `index.html` so everyone gets the new one.
