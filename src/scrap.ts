import { Elysia } from "elysia";
import fs from "fs";
import path from "path";

const app = new Elysia();

const QST_DIR = path.join(process.cwd(), "qst");

if (!fs.existsSync(QST_DIR)) {
  fs.mkdirSync(QST_DIR, { recursive: true });
}

async function callOpenAIAndSave() {
  try {
    const payload = {
      // text: `so you are goin got give me only in json response, no markdown nothing pure json, the json will be an array with qst:string, options:string[], ans index of option so u will generate 15 javascript related question with options and ans and in json give proper interviewer type questions`,
      text: "make sure all are different and new question from each others and old ones now create new 15 questions and return in json format only",
    };

    const res = await fetch("http://localhost:4001/openai", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      throw new Error(`Request failed with status ${res.status}`);
    }

    const data = await res.json();

    const qstCount =
      fs.readdirSync(QST_DIR).filter((file) => file.endsWith(".json")).length +
      1;

    const filePath = path.join(QST_DIR, `${qstCount}.json`);

    fs.writeFileSync(
      filePath,
      JSON.stringify(
        JSON.parse(data.text),

        null,
        2,
      ),
    );

    console.log(`Saved: qst/${qstCount}.json`);
  } catch (error) {
    console.error("Error calling /openai:", error);
  }
}

// Run immediately once
callOpenAIAndSave();

// Run every 5 minutes
setInterval(callOpenAIAndSave, 1 * 60 * 1000);

app.get("/", () => {
  return {
    status: "running",
    message: "OpenAI caller is running every 5 minutes",
  };
});

app.listen(3000);

console.log("Server running on http://localhost:3000");
