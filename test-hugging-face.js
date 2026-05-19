/**
 * Direct test of the Hugging Face Inference API (free tier).
 * Run: node test-hugging-face.js
 * Saves result to outputs/test/test_master_hf.jpg on success.
 * Model: black-forest-labs/FLUX.1-schnell (free, fast, good quality)
 */

const fs = require("fs");
const path = require("path");
const https = require("https");

function loadEnv() {
  const envPath = path.join(__dirname, ".env");
  const lines = fs.readFileSync(envPath, "utf8").split("\n");
  for (const line of lines) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const [key, ...v] = t.split("=");
    process.env[key.trim()] = v.join("=").trim();
  }
}

loadEnv();

const HF_KEY = process.env.HUGGING_FACE_API_KEY;
if (!HF_KEY || HF_KEY.startsWith("hf_PASTE")) {
  console.error("ERROR: Set HUGGING_FACE_API_KEY in your .env file first.");
  console.error("Get a free key at: https://huggingface.co/settings/tokens");
  process.exit(1);
}

const PROMPT =
  "Commercial jewelry photography of a Diamond Solitaire Pendant Necklace, " +
  "18kt recycled gold vermeil, cable-link chain, lab-grown Asscher-cut diamond, " +
  "centered on a pure seamless solid white (#FFFFFF) background, " +
  "ultra-sharp detail, professional studio lighting, 8K resolution, photorealistic";

// HF Inference Providers API (2025) — new router URL format
// Model options (all free): FLUX.1-schnell, stabilityai/stable-diffusion-xl-base-1.0
const MODEL = "black-forest-labs/FLUX.1-schnell";
const HF_HOST = "router.huggingface.co";
const HF_PATH = `/hf-inference/models/${MODEL}`;

function callHuggingFace() {
  return new Promise((resolve, reject) => {
    const bodyStr = JSON.stringify({ inputs: PROMPT });
    const bodyBuffer = Buffer.from(bodyStr, "utf8");

    const options = {
      hostname: HF_HOST,
      path: HF_PATH,
      method: "POST",
      headers: {
        Authorization: `Bearer ${HF_KEY}`,
        "Content-Type": "application/json",
        "Content-Length": bodyBuffer.length,
      },
    };

    console.log("Calling Hugging Face Inference API...");
    console.log("Model:", MODEL);
    console.log("(First call may be slow if model is loading — up to 60s)");

    const req = https.request(options, (res) => {
      console.log("HTTP Status:", res.statusCode, res.statusMessage);
      console.log("Content-Type:", res.headers["content-type"]);

      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const buf = Buffer.concat(chunks);
        if (res.statusCode === 200) {
          resolve({ buffer: buf, contentType: res.headers["content-type"] });
        } else {
          reject(new Error(`API returned ${res.statusCode}: ${buf.toString("utf8").slice(0, 300)}`));
        }
      });
    });

    req.on("error", reject);
    req.write(bodyBuffer);
    req.end();
  });
}

async function main() {
  try {
    const { buffer, contentType } = await callHuggingFace();

    const ext = contentType && contentType.includes("png") ? "png" : "jpg";
    const outDir = path.join(__dirname, "outputs", "test");
    fs.mkdirSync(outDir, { recursive: true });
    const outPath = path.join(outDir, `test_master_hf.${ext}`);
    fs.writeFileSync(outPath, buffer);

    console.log("\n✓ SUCCESS! Image saved to:", outPath);
    console.log("File size:", buffer.length, "bytes");
  } catch (err) {
    console.error("\n✗ FAILED:", err.message);
    process.exit(1);
  }
}

main();
