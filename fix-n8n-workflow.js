/**
 * Uses the n8n REST API to inspect workflows and fix Stability AI HTTP Request nodes.
 * Run: node fix-n8n-workflow.js
 */

const fs = require("fs");
const path = require("path");
const http = require("http");

// Load .env manually
function loadEnv() {
  const envPath = path.join(__dirname, ".env");
  if (!fs.existsSync(envPath)) {
    console.error("ERROR: .env file not found.");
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

const N8N_API_KEY = process.env.N8N_API_KEY;
const N8N_BASE_URL = process.env.N8N_BASE_URL || "http://localhost:5678";

if (!N8N_API_KEY || N8N_API_KEY === "PASTE_YOUR_N8N_API_KEY_HERE") {
  console.error("ERROR: Set N8N_API_KEY in your .env file first.");
  process.exit(1);
}

const baseUrl = new URL(N8N_BASE_URL);

function n8nRequest(method, urlPath, body = null) {
  return new Promise((resolve, reject) => {
    const bodyStr = body ? JSON.stringify(body) : null;
    const options = {
      hostname: baseUrl.hostname,
      port: baseUrl.port || 80,
      path: urlPath,
      method,
      headers: {
        "X-N8N-API-KEY": N8N_API_KEY,
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(bodyStr ? { "Content-Length": Buffer.byteLength(bodyStr) } : {}),
      },
    };

    const req = http.request(options, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        if (res.statusCode >= 200 && res.statusCode < 300) {
          try { resolve(JSON.parse(text)); } catch { resolve(text); }
        } else {
          reject(new Error(`n8n API ${res.statusCode}: ${text}`));
        }
      });
    });

    req.on("error", reject);
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

// The correct Stability AI endpoint and node configuration
const STABILITY_ENDPOINT = "https://api.stability.ai/v2beta/stable-image/generate/core";

function buildCorrectHttpNode(nodeName, prompt, negativePrompt) {
  return {
    parameters: {
      method: "POST",
      url: STABILITY_ENDPOINT,
      authentication: "predefinedCredentialType",
      nodeCredentialType: "httpHeaderAuth",
      sendHeaders: true,
      headerParameters: {
        parameters: [
          { name: "Accept", value: "image/*" },
        ],
      },
      sendBody: true,
      contentType: "multipart-form-data",
      bodyParameters: {
        parameters: [
          { name: "prompt", value: prompt },
          { name: "negative_prompt", value: negativePrompt },
          { name: "output_format", value: "png" },
          { name: "aspect_ratio", value: "1:1" },
        ],
      },
      options: {
        response: {
          response: {
            responseFormat: "file",
          },
        },
      },
    },
    credentials: {
      httpHeaderAuth: {
        id: null, // will be resolved after listing credentials
        name: "Stability AI",
      },
    },
  };
}

async function main() {
  console.log("Connecting to n8n at", N8N_BASE_URL, "...\n");

  // 1. List all workflows
  const workflowsResp = await n8nRequest("GET", "/api/v1/workflows");
  const workflows = workflowsResp.data || workflowsResp;
  console.log(`Found ${workflows.length} workflow(s):`);
  workflows.forEach((wf) => console.log(`  [${wf.id}] ${wf.name} (active: ${wf.active})`));

  if (workflows.length === 0) {
    console.log("\nNo workflows found. Import nlanlaVictory_Phase1_workflow.json into n8n first.");
    return;
  }

  // 2. List credentials to find Stability AI credential ID
  const credsResp = await n8nRequest("GET", "/api/v1/credentials");
  const creds = credsResp.data || credsResp;
  console.log(`\nFound ${creds.length} credential(s):`);
  creds.forEach((c) => console.log(`  [${c.id}] ${c.name} (type: ${c.type})`));

  const stabCred = creds.find(
    (c) => c.name === "Stability AI" || c.name.toLowerCase().includes("stability")
  );
  if (!stabCred) {
    console.log('\nWARNING: No "Stability AI" credential found in n8n.');
    console.log('Create one: n8n → Credentials → Add → Header Auth → Name: "Stability AI"');
    console.log('  Header Name: Authorization');
    console.log('  Header Value: Bearer sk-YOUR_KEY_HERE');
  } else {
    console.log(`\n✓ Found Stability AI credential: [${stabCred.id}] ${stabCred.name}`);
  }

  // 3. For each workflow, show all HTTP Request nodes pointing at Stability AI
  for (const wf of workflows) {
    const detail = await n8nRequest("GET", `/api/v1/workflows/${wf.id}`);
    const nodes = detail.nodes || [];
    const httpNodes = nodes.filter(
      (n) =>
        n.type === "n8n-nodes-base.httpRequest" &&
        (n.parameters?.url || "").includes("stability.ai")
    );

    if (httpNodes.length === 0) {
      console.log(`\nWorkflow "${wf.name}": no Stability AI HTTP nodes found.`);
      continue;
    }

    console.log(`\nWorkflow "${wf.name}" [${wf.id}] — ${httpNodes.length} Stability AI node(s):`);
    httpNodes.forEach((n) => {
      console.log(`  Node: "${n.name}"`);
      console.log(`    URL: ${n.parameters?.url}`);
      console.log(`    Auth: ${JSON.stringify(n.credentials)}`);
      console.log(`    Body type: ${n.parameters?.contentType}`);
      console.log(`    Send body: ${n.parameters?.sendBody}`);
      const bodyParams = n.parameters?.bodyParameters?.parameters || [];
      bodyParams.forEach((p) => console.log(`    Param: ${p.name} = ${String(p.value).slice(0, 60)}...`));
    });

    // 4. Offer to patch the nodes
    console.log(`\nPatching HTTP Request nodes to correct configuration...`);
    // Build updated nodes array
    const updatedNodes = nodes.map((n) => {
      if (
        n.type === "n8n-nodes-base.httpRequest" &&
        (n.parameters?.url || "").includes("stability.ai")
      ) {
        const prompt = n.parameters?.bodyParameters?.parameters?.find(
          (p) => p.name === "prompt"
        )?.value || "={{$json.masterPrompt}}";
        const negPrompt = n.parameters?.bodyParameters?.parameters?.find(
          (p) => p.name === "negative_prompt"
        )?.value || "={{$json.negativePrompt}}";

        const fix = buildCorrectHttpNode(n.name, prompt, negPrompt);
        if (stabCred) {
          fix.credentials.httpHeaderAuth.id = stabCred.id;
        }

        return {
          ...n,
          parameters: { ...n.parameters, ...fix.parameters },
          credentials: fix.credentials,
        };
      }
      return n;
    });

    // PUT the updated workflow back
    await n8nRequest("PUT", `/api/v1/workflows/${wf.id}`, {
      ...detail,
      nodes: updatedNodes,
    });
    console.log(`✓ Workflow "${wf.name}" updated successfully.`);
  }

  console.log("\nDone. Run the workflow manually in n8n to test.");
}

main().catch((err) => {
  console.error("FAILED:", err.message);
  process.exit(1);
});
