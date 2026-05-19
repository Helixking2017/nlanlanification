/**
 * Direct test of the Stability AI API.
 * Run: node test-stability-ai.js
 * Saves the result to outputs/test/test_master.png on success.
 */

const fs = require("fs");
const path = require("path");
const https = require("https");

// Load .env manually (no extra packages needed)
function loadEnv() {
  const envPath = path.join(__dirname, ".env");
  if (!fs.existsSync(envPath)) {
    console.error("ERROR: .env file not found. Create one from .env.template.");
    process.exit(1);
  }
  const lines = fs.readFileSync(envPath, "utf8").split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const [key, ...valueParts] = trimmed.split("=");
    process.env[key.trim()] = valueParts.join("=").trim();
  }
}

loadEnv();

const API_KEY = process.env.STABILITY_AI_API_KEY;
if (!API_KEY || API_KEY.startsWith("sk-PASTE")) {
  console.error("ERROR: Set STABILITY_AI_API_KEY in your .env file first.");
  process.exit(1);
}

const PROMPT =
  "Commercial jewelry photography of a Diamond Solitaire Pendant Necklace, " +
  "18kt recycled gold vermeil over recycled 925 sterling silver, cable-link chain, " +
  "lab-grown Asscher-cut diamond in square four-prong setting, high polish finish, " +
  "centered on a pure seamless solid white (#FFFFFF) background, macro microlens focus, " +
  "ultra-sharp detail, crisp textures, shallow depth of field, elegant cinematic bokeh, " +
  "high-end editorial studio lighting, realistic light caustics, physical light refractions, " +
  "professional brilliant metallic gold shine, natural sparkling facets on diamond, " +
  "the product fills 85% of the frame, zero props or distractions, 8K resolution, photorealistic";

const NEGATIVE_PROMPT =
  "blurry, out of focus, watermark, text, logo, low quality, deformed, distorted, " +
  "extra items, colored background, grey background, shadow artifacts, warped jewelry, duplicate";

// Build multipart/form-data manually
function buildFormData(fields) {
  const boundary = "----FormBoundary" + Math.random().toString(36).slice(2);
  const parts = [];
  for (const [name, value] of Object.entries(fields)) {
    parts.push(
      `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}`
    );
  }
  const body = parts.join("\r\n") + `\r\n--${boundary}--\r\n`;
  return { boundary, body };
}

function callStabilityAI() {
  return new Promise((resolve, reject) => {
    const { boundary, body } = buildFormData({
      prompt: PROMPT,
      negative_prompt: NEGATIVE_PROMPT,
      output_format: "png",
      aspect_ratio: "1:1",
    });

    const bodyBuffer = Buffer.from(body, "utf8");

    const options = {
      hostname: "api.stability.ai",
      path: "/v2beta/stable-image/generate/core",
      method: "POST",
      headers: {
        Authorization: `Bearer ${API_KEY}`,
        Accept: "image/*",
        "Content-Type": `multipart/form-data; boundary=${boundary}`,
        "Content-Length": bodyBuffer.length,
      },
    };

    console.log("Calling Stability AI API...");
    console.log("Endpoint:", `https://${options.hostname}${options.path}`);

    const req = https.request(options, (res) => {
      console.log("HTTP Status:", res.statusCode, res.statusMessage);
      console.log("Response headers:", JSON.stringify(res.headers, null, 2));

      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        const responseBuffer = Buffer.concat(chunks);
        if (res.statusCode === 200) {
          resolve(responseBuffer);
        } else {
          reject(
            new Error(
              `API returned ${res.statusCode}: ${responseBuffer.toString("utf8")}`
            )
          );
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
    const imageBuffer = await callStabilityAI();

    const outDir = path.join(__dirname, "outputs", "test");
    fs.mkdirSync(outDir, { recursive: true });
    const outPath = path.join(outDir, "test_master.png");
    fs.writeFileSync(outPath, imageBuffer);

    console.log("\n✓ SUCCESS! Image saved to:", outPath);
    console.log("File size:", imageBuffer.length, "bytes");
  } catch (err) {
    console.error("\n✗ FAILED:", err.message);
    process.exit(1);
  }
}

main();
