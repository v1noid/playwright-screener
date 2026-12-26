// rate-limit-test.js

const API_URL = "https://api.careguidebd.com/contact/";
const RPS = 20;
const DURATION_SECONDS = 3000;

const METHOD = "POST";

const PAYLOAD = {
  email: "ads@asda.com",
  message: "asdas",
  name: "asdsa",
  phone: "asdasdas",
  preferredCallTime: "Night (6 PM – 11 PM)",
  helpWith: "Web Development",
};

const HEADERS = {
  "Accept-Encoding": "gzip, deflate, br, zstd",
  "Accept-Language": "en-US,en;q=0.9",
  "Cache-Control": "no-cache",
  "Content-Type": "application/json",
  Origin: "https://careguidebd.com",
  Pragma: "no-cache",
  Priority: "u=1, i",
  Referer: "https://careguidebd.com/",
  "Sec-CH-UA": `"Google Chrome";v="149", "Chromium";v="149", "Not)A;Brand";v="24"`,
  "Sec-CH-UA-Mobile": "?0",
  "Sec-CH-UA-Platform": `"macOS"`,
  "Sec-Fetch-Dest": "empty",
  "Sec-Fetch-Mode": "cors",
  "Sec-Fetch-Site": "same-site",
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36",
  "X-API-Key": "cottageadminmrdev",
};

let totalRequests = 0;
let successCount = 0;
let rateLimitedCount = 0;
let failedCount = 0;

async function sendRequest() {
  totalRequests++;

  try {
    const res = await fetch(API_URL, {
      method: METHOD,
      headers: HEADERS,
      body: JSON.stringify(PAYLOAD),
    });

    if (res.status === 429) {
      rateLimitedCount++;
      console.log(`[429] Rate limited`);
    } else if (res.ok) {
      successCount++;
      console.log(`[${res.status}] Success`);
    } else {
      failedCount++;
      const text = await res.text().catch(() => "");
      console.log(`[${res.status}] Failed`, text.slice(0, 200));
    }
  } catch (error) {
    failedCount++;
    console.log(`[ERROR] ${error.message}`);
  }
}

function printStats() {
  console.log("\n--- Test Result ---");
  console.log("API URL:", API_URL);
  console.log("RPS:", RPS);
  console.log("Duration:", `${DURATION_SECONDS}s`);
  console.log("Total Requests:", totalRequests);
  console.log("Success:", successCount);
  console.log("Rate Limited 429:", rateLimitedCount);
  console.log("Failed:", failedCount);
}

console.log(`Starting rate limit test: ${RPS} RPS for ${DURATION_SECONDS}s`);

const intervalMs = 1000 / RPS;

const interval = setInterval(() => {
  sendRequest();
}, intervalMs);

setTimeout(() => {
  clearInterval(interval);

  setTimeout(() => {
    printStats();
    process.exit(0);
  }, 2000);
}, DURATION_SECONDS * 1000);
