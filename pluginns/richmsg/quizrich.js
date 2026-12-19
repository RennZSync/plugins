import crypto from "crypto";

let handler = async (m, { conn }) => {
  let participants = m.isGroup
    ? (await conn.groupMetadata(m.chat)).participants.map(p => p.id)
    : [m.sender];

  const soal = [
    { q: "2 + 2 = ?", o: ["3","4","5","6"], c: 1, e: "2 + 2 = 4" },
    { q: "5 x 3 = ?", o: ["10","12","15","20"], c: 2, e: "5 x 3 = 15" },
    { q: "10 - 7 = ?", o: ["2","3","4","5"], c: 1, e: "10 - 7 = 3" },
    { q: "20 / 4 = ?", o: ["4","5","6","8"], c: 1, e: "20 / 4 = 5" },
    { q: "9 + 6 = ?", o: ["13","14","15","16"], c: 2, e: "9 + 6 = 15" },
    { q: "7 x 7 = ?", o: ["42","47","49","56"], c: 2, e: "7 x 7 = 49" },
    { q: "100 - 45 = ?", o: ["45","55","65","35"], c: 1, e: "100 - 45 = 55" },
    { q: "36 / 6 = ?", o: ["5","6","7","8"], c: 1, e: "36 / 6 = 6" },
    { q: "12 + 18 = ?", o: ["20","28","30","32"], c: 2, e: "12 + 18 = 30" },
    { q: "8 x 9 = ?", o: ["64","72","81","69"], c: 1, e: "8 x 9 = 72" },
    { q: "15 - 9 = ?", o: ["5","6","7","4"], c: 1, e: "15 - 9 = 6" },
    { q: "45 / 5 = ?", o: ["7","8","9","10"], c: 2, e: "45 / 5 = 9" },
    { q: "25 + 25 = ?", o: ["40","45","50","55"], c: 2, e: "25 + 25 = 50" },
    { q: "6 x 6 = ?", o: ["30","36","42","48"], c: 1, e: "6 x 6 = 36" },
    { q: "50 - 23 = ?", o: ["23","27","33","37"], c: 1, e: "50 - 23 = 27" },
    { q: "81 / 9 = ?", o: ["8","9","10","11"], c: 1, e: "81 / 9 = 9" },
    { q: "14 + 17 = ?", o: ["29","30","31","32"], c: 2, e: "14 + 17 = 31" },
    { q: "11 x 11 = ?", o: ["111","121","131","101"], c: 1, e: "11 x 11 = 121" },
    { q: "90 - 36 = ?", o: ["44","54","64","56"], c: 1, e: "90 - 36 = 54" },
    { q: "64 / 8 = ?", o: ["6","7","8","9"], c: 2, e: "64 / 8 = 8" },
    { q: "33 + 19 = ?", o: ["42","52","62","50"], c: 1, e: "33 + 19 = 52" },
    { q: "9 x 9 = ?", o: ["72","81","99","18"], c: 1, e: "9 x 9 = 81" },
    { q: "70 - 28 = ?", o: ["32","42","52","48"], c: 1, e: "70 - 28 = 42" },
    { q: "100 / 10 = ?", o: ["5","10","20","100"], c: 1, e: "100 / 10 = 10" },
    { q: "48 + 37 = ?", o: ["75","85","95","80"], c: 1, e: "48 + 37 = 85" }
  ];

  const sections = [
    {
      __typename: "GenAIUnifiedResponseSection",
      view_model: {
        __typename: "GenAISingleLayoutViewModel",
        primitive: {
          __typename: "GenAIMarkdownTextUXPrimitive",
          text: "Halo {{viewer}}friend{{/viewer}}! Kerjain 25 quiz ini ya",
          inline_entities: [{
            __typename: "GenAITextInlineEntity",
            key: "viewer",
            metadata: {
              __typename: "GenAIClientResolvedValueItem",
              value_type: "VIEWER_NAME"
            }
          }]
        }
      }
    },
    {
      __typename: "GenAIUnifiedResponseSection",
      view_model: {
        __typename: "GenAISingleLayoutViewModel",
        primitive: {
          __typename: "GenAIQuizPrimitive",
          title: "Quick quiz",
          subject: "Math",
          questions: soal.map(s => ({
            __typename: "GenAIQuizQuestion",
            question: { __typename: "GenAIStudyMarkdownText", text: s.q },
            options: s.o.map(text => ({
              __typename: "GenAIStudyMarkdownText",
              text
            })),
            correct_indices: [s.c],
            explanation: { __typename: "GenAIStudyMarkdownText", text: s.e }
          }))
        }
      }
    }
  ];

  await conn.relayMessage(m.chat, {
    botForwardedMessage: {
      message: {
        richResponseMessage: {
          messageType: 1,
          unifiedResponse: {
            data: Buffer.from(JSON.stringify({
              __typename: "GenAIUnifiedResponse",
              response_id: crypto.randomUUID(),
              sections
            })).toString("base64")
          },
          contextInfo: {
            isForwarded: true,
            forwardOrigin: 4,
            mentionedJid: participants
          }
        }
      }
    }
  }, {});
};

handler.help = ["quizrich"];
handler.tags = ["game"];
handler.command = /^(quizrich|quiz)$/i;
handler.group = true;
handler.owner = true;

export default handler;
