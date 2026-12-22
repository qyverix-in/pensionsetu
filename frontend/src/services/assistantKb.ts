import type { AppLang } from '@/types';

interface KbEntry {
  keywords: string[];
  en: string;
  te: string;
  hi: string;
}

// Local curated knowledge base — zero personal/financial data sent to external LLMs.
const KB: KbEntry[] = [
  {
    keywords: ['dob', 'birth', 'year', '1985', '1986', 'mismatch', 'పుట్టిన', 'जन्म'],
    en: 'If the birth year on your form differs from your sample ID, open "Fix Before Submitting", verify the correct date against your document, update Step 3 or upload a clearer document, or request human officer review. PensionSetu never silently overwrites identity data.',
    te: 'ఫారమ్‌లోని పుట్టిన సంవత్సరం మీ నమూనా ఐడీతో సరిపోలకపోతే, "సమర్పించే ముందు సరిదిద్దండి" తెరిచి సరైన తేదీని దశ 3 లో సవరించండి లేదా అధికారి సమీక్ష కోరండి. PensionSetu మీ అనుమతి లేకుండా వివరాలను మార్చదు.',
    hi: 'यदि फ़ॉर्म का जन्म वर्ष आपके नमूना आईडी से मेल नहीं खाता, तो "जमा करने से पहले सुधारें" खोलें और चरण 3 में सुधारें या अधिकारी समीक्षा का अनुरोध करें। PensionSetu चुपचाप डेटा नहीं बदलता।',
  },
  {
    keywords: ['minor', 'guardian', 'nominee', 'child', '18', 'నామినీ', 'గార్డియన్', 'नॉमिनी', 'अभिभावक'],
    en: 'When a nominee is under 18 years old, PensionSetu automatically calculates their age and requires guardian details (name, relationship, and date of birth). This prevents avoidable rejection during officer verification.',
    te: 'నామినీ వయస్సు 18 సంవత్సరాల లోపు ఉంటే, PensionSetu స్వయంచాలకంగా గార్డియన్ వివరాలను (పేరు, సంబంధం, పుట్టిన తేదీ) తప్పనిసరి చేస్తుంది.',
    hi: 'जब नॉमिनी 18 वर्ष से कम उम्र का होता है, तो PensionSetu स्वतः उसकी आयु की गणना करके अभिभावक विवरण अनिवार्य करता है।',
  },
  {
    keywords: ['blur', 'blurry', 'glare', 'dark', 'crop', 'quality', 'ocr', 'tesseract', 'scan', 'స్కాన్', 'మసక', 'धुंधला'],
    en: 'Document checks run locally inside your browser using a Web Worker and Tesseract.js. Place the sample document flat on a well-lit surface, avoid overhead flash glare, and keep all four corners inside the frame. OCR is strictly an entry aid and never proof of authenticity.',
    te: 'డాక్యుమెంట్ తనిఖీలు మీ బ్రౌజర్‌లోనే జరుగుతాయి. నమూనా డాక్యుమెంట్‌ను మంచి వెలుతురులో నేరుగా ఉంచి, నాలుగు మూలలు కనిపించేలా ఫోటో తీయండి.',
    hi: 'दस्तावेज़ जाँच आपके ब्राउज़र में स्थानीय रूप से चलती है। अच्छी रोशनी में चारों कोनों को फ़्रेम में रखें। OCR केवल प्रविष्टि सहायता है, प्रामाणिकता का प्रमाण नहीं।',
  },
  {
    keywords: ['kyc', 'aadhaar', 'digilocker', 'ckyc', 'bank', 'otp', 'ఆధార్', 'आधार'],
    en: 'All KYC providers in PensionSetu are simulated mock interfaces for hackathon evaluation. Never enter real Aadhaar, PAN, bank account numbers, or live OTPs. Selecting Aadhaar OTP, DigiLocker, or CKYC avoids duplicate document uploads.',
    te: 'PensionSetu లోని అన్ని KYC ప్రొవైడర్లు సిమ్యులేటెడ్ డెమో ఇంటర్‌ఫేస్‌లు మాత్రమే. నిజమైన ఆధార్, PAN లేదా బ్యాంక్ నంబర్లను నమోదు చేయవద్దు.',
    hi: 'PensionSetu के सभी KYC प्रदाता सिम्युलेटेड हैं। असली आधार, PAN या बैंक विवरण न डालें।',
  },
  {
    keywords: ['offline', 'network', 'internet', 'disconnect', 'resume', 'save', 'checkpoint', 'ఇంటర్నెట్', 'ऑफ़लाइन'],
    en: 'If connectivity drops, PensionSetu keeps your unsaved edits in memory (never storing KYC data in browser caches) and shows the last confirmed server checkpoint. Once online, pending checkpoints sync safely using idempotency keys.',
    te: 'ఇంటర్నెట్ పోతే మీ మార్పులు మెమరీలో భద్రంగా ఉంటాయి మరియు చివరి సర్వర్ చెక్‌పాయింట్ చూపబడుతుంది. కనెక్షన్ తిరిగి వచ్చినప్పుడు సురక్షితంగా సింక్ అవుతుంది.',
    hi: 'इंटरनेट जाने पर बदलाव मेमोरी में सुरक्षित रहते हैं और अंतिम सर्वर चेकपॉइंट दिखता है। पुनः जुड़ने पर यह सुरक्षित रूप से सिंक होता है।',
  },
  {
    keywords: ['score', 'readiness', 'approval', 'percent', 'సిద్ధత', 'तत्परता'],
    en: 'The 0–100 Readiness Score transparently shows how many applicable requirements are complete. It is strictly a completeness indicator — never a probability of government approval.',
    te: '0–100 సిద్ధత స్కోరు మీ దరఖాస్తు పూర్తి స్థాయిని మాత్రమే చూపుతుంది; ఇది ప్రభుత్వ ఆమోద సంభావ్యత కాదు.',
    hi: '0–100 तत्परता स्कोर केवल पूर्णता का संकेतक है — यह सरकारी स्वीकृति की संभावना नहीं है।',
  },
  {
    keywords: ['privacy', 'security', 'encrypt', 'data', 'safe', 'గోప్యత', 'सुरक्षा'],
    en: 'Sensitive fields are encrypted in the database, documents live in private storage outside the web root, audit logs redact personal payloads, and zero KYC records are stored in localStorage, IndexedDB, or service worker caches.',
    te: 'సున్నితమైన వివరాలు డేటాబేస్‌లో ఎన్‌క్రిప్ట్ చేయబడతాయి మరియు డాక్యుమెంట్లు ప్రైవేట్ నిల్వలో ఉంటాయి. బ్రౌజర్ క్యాష్‌లో KYC డేటా సేవ్ చేయబడదు.',
    hi: 'संवेदनशील फ़ील्ड डेटाबेस में एन्क्रिप्ट होते हैं और दस्तावेज़ निजी भंडारण में रहते हैं। ब्राउज़र कैश में कोई KYC डेटा नहीं रखा जाता।',
  },
  {
    keywords: ['tier', 'fund', 'equity', 'allocation', 'active', 'auto', '100', 'పెట్టుబడి', 'निवेश'],
    en: 'Tier I is the primary retirement account and Tier II is optional. In Active choice, Equity + Corporate Debt + Govt Securities + Alternative Assets must add up to exactly 100%. All fund names and figures shown are illustrative only.',
    te: 'టైర్ I ప్రధాన పదవీ విరమణ ఖాతా, టైర్ II ఐచ్ఛికం. యాక్టివ్ ఎంపికలో అన్ని కేటాయింపుల మొత్తం సరిగ్గా 100% ఉండాలి.',
    hi: 'टियर I मुख्य खाता है और टियर II वैकल्पिक। सक्रिय विकल्प में कुल आवंटन ठीक 100% होना चाहिए।',
  },
  {
    keywords: ['pran', 'payment', 'submit', 'pdf', 'acknowledgement', 'రసీదు', 'पावती'],
    en: 'Step 10 runs a simulated contribution payment (with success, failure, and retry options) protected against duplicates via idempotency keys. On success, PensionSetu generates a DEMO-PRAN identifier and downloadable PDF acknowledgement.',
    te: 'దశ 10 లో సిమ్యులేటెడ్ చెల్లింపు పూర్తయిన తర్వాత DEMO-PRAN మరియు డౌన్‌లోడ్ చేయగల PDF రసీదు రూపొందించబడతాయి.',
    hi: 'चरण 10 में सिम्युलेटेड भुगतान के बाद DEMO-PRAN और डाउनलोड योग्य PDF पावती मिलती है।',
  },
  {
    keywords: ['officer', 'admin', 'evaluation', 'benchmark', '24', '14', '4', 'అధికారి', 'మూల్యాంకనం'],
    en: 'Use the Demo Centre to switch into the Verification Officer portal (side-by-side comparison, request corrections, approve demo verification) or Admin portal (analytics from 100+ seeded synthetic records and the reproducible 24-case rule-engine evaluation).',
    te: 'డెమో కేంద్రం నుండి అధికారి పోర్టల్ లేదా అడ్మిన్ పోర్టల్ (24-కేసుల నియమ-ఇంజిన్ మూల్యాంకనం) తెరవవచ్చు.',
    hi: 'डेमो केंद्र से अधिकारी पोर्टल या एडमिन पोर्टल और 24-केस मूल्यांकन रिपोर्ट खोल सकते हैं।',
  },
];

export function askSetuAssistant(question: string, lang: AppLang): string {
  const q = question.toLowerCase();

  // Warn immediately if user appears to paste a real-looking 12-digit ID or PAN
  if (/\b\d{4}\s?\d{4}\s?\d{4}\b/.test(q) || /\b[a-z]{5}\d{4}[a-z]\b/i.test(q)) {
    return lang === 'te'
      ? 'భద్రతా హెచ్చరిక: దయచేసి నిజమైన గుర్తింపు సంఖ్యలను చాట్‌లో టైప్ చేయవద్దు. కల్పిత డెమో రిఫరెన్స్‌లను (DEMO-ID-0001) మాత్రమే ఉపయోగించండి.'
      : lang === 'hi'
        ? 'सुरक्षा चेतावनी: कृपया असली पहचान संख्या टाइप न करें। केवल काल्पनिक डेमो संदर्भ (DEMO-ID-0001) का उपयोग करें।'
        : 'Privacy warning: Please do not type real ID numbers into Setu Assistant. Use fictional demo references like DEMO-ID-0001 only.';
  }

  let best: KbEntry | null = null;
  let bestScore = 0;

  for (const entry of KB) {
    let score = 0;
    for (const kw of entry.keywords) {
      if (q.includes(kw.toLowerCase())) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      best = entry;
    }
  }

  if (best && bestScore > 0) {
    return best[lang];
  }

  if (lang === 'te') {
    return 'నన్ను KYC మార్గాలు, పుట్టిన తేదీ సరిపోలిక, మైనర్ నామినీ గార్డియన్ నియమం, ఆన్-డివైస్ OCR, ఆఫ్‌లైన్ సేవ్ లేదా సిద్ధత స్కోరు గురించి అడగండి.';
  }
  if (lang === 'hi') {
    return 'मुझसे KYC मार्ग, जन्म तिथि अंतर, नाबालिग नॉमिनी अभिभावक नियम, ऑन-डिवाइस OCR, ऑफ़लाइन सेव या तत्परता स्कोर के बारे में पूछें।';
  }
  return 'Try asking me about KYC routes, birth-year mismatch (Lakshmi demo), minor nominee guardian rules, on-device OCR scanning, offline checkpoint recovery, privacy safeguards, or the 24-case evaluation.';
}
