require("dotenv").config();
const Groq = require("groq-sdk");
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

async function testGroq() {
  try {
    console.log("Provider:", process.env.AI_PROVIDER);
    console.log("Model:", process.env.GROQ_MODEL);
    const response = await groq.chat.completions.create({
      model: process.env.GROQ_MODEL,
      messages: [{ role: "user", content: "Hello! Introduce yourself briefly." }],
      temperature: 0.5,
      max_tokens: 200
    });
    console.log("SUCCESS!");
    console.log(response.choices[0].message.content);
  } catch (error) {
    console.error("GROQ ERROR:", error.status, error.message);
  }
}
testGroq();
