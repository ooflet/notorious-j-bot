import fs from "fs";
import path from "path";
import { App } from "@slack/bolt";
import { config } from "dotenv";

config();

const app = new App({
    token: process.env.SLACK_BOT_TOKEN!,
    signingSecret: process.env.SLACK_SIGNING_SECRET!,
});

const DB_PATH = path.resolve(process.cwd(), "notoriety.json");
type DB = Record<string, number>;

function loadDB(): DB {
    if (!fs.existsSync(DB_PATH)) {
        fs.writeFileSync(DB_PATH, JSON.stringify({}, null, 2));
        return {};
    }
    return JSON.parse(fs.readFileSync(DB_PATH, "utf-8"));
}

function saveDB(db: DB): void {
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

function addNotoriety(userId: string, points = 1): number {
    const db = loadDB();
    db[userId] = (db[userId] || 0) + points;
    saveDB(db);
    return db[userId];
}

const wordsFilePath = path.resolve(process.cwd(), "badwords.txt");
const badWords = fs.readFileSync(wordsFilePath, "utf-8")
    .split(/\r?\n/)
    .map((w) => w.trim())
    .filter(Boolean);

const escapeRegex = (str: string) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wordRegex = badWords.length > 0
    ? new RegExp(`\\b(${badWords.map(escapeRegex).join("|")})\\b`, "i")
    : null;

(async () => {
    app.event("member_joined_channel", async ({ event, say }) => {
        if (event.channel === process.env.CHANNEL_ID) {
            const db = loadDB();
            if (!(event.user in db)) {
                db[event.user] = 0;
                saveDB(db);
            }
            await say(`<@${event.user}> has automatically registered themselves to participate in the notoriety by joining <#${event.channel}>.. glhf`);
        }
    });

    app.message(/notoriety/, async ({ event, say }) => {
        if (event.channel === process.env.CHANNEL_ID) {
            await say(`notoriety mentioned :2slimey:`);
        }
    });

    app.message(async ({ event, message, say }) => {
        if (message.subtype || !("text" in message) || !message.text || !message.user || !wordRegex) {
            return;
        }

        if (event.channel === process.env.CHANNEL_ID) {
            const match = message.text.match(wordRegex);
            if (match) {
                const newTotal = addNotoriety(message.user, 1);
                await say(`i heard <@${message.user}> say a bad word... STRIKE!! they now have ${newTotal} notoriety point/s`);
            }
        }
    });

    app.command("/notorise", async ({ command, ack, say, respond }) => {
        await ack();

        const userMatch = command.text.match(/<@([A-Z0-9]+)(?:\|[^>]+)?>/);
        const targetUserId = userMatch?.[1];

        if (targetUserId) {
            const newTotal = addNotoriety(targetUserId, 1);
            await say(`<@${command.user_id}> has just hit <@${targetUserId}> with a notoriety point (now at ${newTotal}) :bangbang: shame them now :anger:`);
        } else {
            await respond("you better tag a valid user (`@user`) instead of just airing me");
        }
    });

    app.command("/top-notoriety", async ({ ack, respond }) => {
        await ack();

        await respond("give me a second")

        const db = loadDB();
        const sorted = Object.entries(db)
            .filter(([, points]) => points > 0)
            .sort(([, a], [, b]) => b - a);

        if (sorted.length === 0) {
            await respond("nobody has any notoriety points yet... yall are behaving too well");
            return;
        }

        const board = sorted
            .map(([userId, points], idx) => `${idx + 1}. <@${userId}>: ${points} notoriety point${points === 1 ? "" : "s"}`)
            .join("\n");

        await respond(`here's whos most notorious right now...\n${board}`);
    });

    await app.start(Number(process.env.PORT) || 3000);

    app.logger.info("notorious j is running!");
})();
