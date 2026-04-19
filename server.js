require("dotenv").config();

const express = require("express");
const path = require("path");

const app = express();
const port = process.env.PORT || 3000;
const apiKey = process.env.OPENAI_API_KEY;

app.use(express.static(path.join(__dirname, "public")));

// Mint a short-lived client secret on the server.
// The browser uses this token to authenticate directly with the Realtime API.
app.get("/token", async (req, res) => {
  if (!apiKey) {
    res.status(500).json({
      error: "OPENAI_API_KEY is not set on the server."
    });
    return;
  }

  try {
    const response = await fetch("https://api.openai.com/v1/realtime/client_secrets", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        session: {
          type: "realtime",
          model: "gpt-4o-realtime-preview",
          output_modalities: ["audio"],
          instructions:
            "You are a helpful voice assistant. Respond conversationally, naturally, and briefly.",
          audio: {
            input: {
              transcription: {
                model: "gpt-4o-mini-transcribe"
              },
              turn_detection: {
                type: "semantic_vad"
              }
            },
            output: {
              voice: "alloy"
            }
          }
        }
      })
    });

    const data = await response.json();

    if (!response.ok) {
      res.status(response.status).json({
        error: data.error?.message || "Failed to create an ephemeral token.",
        details: data
      });
      return;
    }

    res.json(data);
  } catch (error) {
    console.error("Ephemeral token creation failed:", error);
    res.status(500).json({
      error: "Failed to create an ephemeral token."
    });
  }
});

app.listen(port, () => {
  console.log(`Realtime voice assistant server running on http://localhost:${port}`);
});
