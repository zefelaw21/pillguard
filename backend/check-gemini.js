require('dotenv').config();

async function testAI() {
  const provider = process.env.AI_PROVIDER || 'groq';
  console.log('Provider:', provider);

  if (provider === 'groq') {
    const Groq = require('groq-sdk');
    const client = new Groq({ apiKey: process.env.GROQ_API_KEY });
    console.log('API Key starts with:', process.env.GROQ_API_KEY?.slice(0, 8));
    try {
      const completion = await client.chat.completions.create({
        model: process.env.GROQ_MODEL || 'llama-3.1-8b-instant',
        messages: [{ role: 'user', content: 'Say OK in one word' }],
        max_tokens: 5,
      });
      console.log('✅ Groq WORKS:', completion.choices[0].message.content);
    } catch (err) {
      console.log('❌ Groq FAIL:', err.message);
    }

  } else if (provider === 'openai') {
    const OpenAI = require('openai');
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    console.log('API Key starts with:', process.env.OPENAI_API_KEY?.slice(0, 10));
    try {
      const res = await client.chat.completions.create({
        model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
        messages: [{ role: 'user', content: 'Say OK in one word' }],
        max_tokens: 5,
      });
      console.log('✅ OpenAI WORKS:', res.choices[0].message.content);
    } catch (err) {
      console.log('❌ OpenAI FAIL:', err.message);
    }

  } else {
    const { GoogleGenerativeAI } = require('@google/generative-ai');
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    console.log('API Key starts with:', process.env.GEMINI_API_KEY?.slice(0, 10));
    try {
      const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
      const result = await model.generateContent('Say OK in one word');
      console.log('✅ Gemini WORKS:', result.response.text());
    } catch (err) {
      console.log('❌ Gemini FAIL:', err.message?.slice(0, 100));
    }
  }
}

testAI();
