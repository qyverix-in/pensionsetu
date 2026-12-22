import type { AppLang } from '@/types';

interface KbEntry {
  keywords: string[];
  /** Suggestion-chip intents that map straight to this entry. */
  intents?: string[];
  en: string;
  te: string;
  hi: string;
}

/** What the page tells the assistant about where the citizen is. Never personal identifiers. */
export interface AssistantContext {
  path?: string;
  step?: number;
  intent?: string;
  issue?: {
    message: string;
    suggestion?: string | null;
    severity?: string;
  } | null;
}

const STEP_HELP: Record<number, Record<AppLang, string>> = {
  1: { en: 'Step 1 explains what you will need. Read it, choose your language, and tap Next.', te: 'దశ 1 మీకు ఏమి కావాలో చెబుతుంది. చదివి, భాష ఎంచుకుని, తదుపరి నొక్కండి.', hi: 'चरण 1 बताता है कि क्या चाहिए। पढ़ें, भाषा चुनें और आगे दबाएँ।' },
  2: { en: 'Step 2 verifies who you are. Pick one method you can use. If OTP does not work for you, choose DigiLocker, CKYC, or document upload.', te: 'దశ 2 మీ గుర్తింపును ధృవీకరిస్తుంది. మీరు ఉపయోగించగల ఒక పద్ధతిని ఎంచుకోండి. OTP పని చేయకపోతే డిజిలాకర్, CKYC లేదా పత్రాల అప్‌లోడ్ ఎంచుకోండి.', hi: 'चरण 2 आपकी पहचान सत्यापित करता है। जो तरीका आप उपयोग कर सकें वह चुनें। OTP काम न करे तो डिजीलॉकर, CKYC या दस्तावेज़ अपलोड चुनें।' },
  3: { en: 'Step 3 asks for your personal details. Type your name and date of birth exactly as on your ID. If something does not match, I will show you right away.', te: 'దశ 3 లో మీ వ్యక్తిగత వివరాలు. పేరు, పుట్టిన తేదీని మీ ఐడీలో ఉన్నట్లే నమోదు చేయండి. సరిపోలకపోతే వెంటనే చూపిస్తాను.', hi: 'चरण 3 में आपके व्यक्तिगत विवरण। नाम और जन्म तिथि पहचान पत्र जैसी ही लिखें। मेल न खाने पर तुरंत दिखाऊँगा।' },
  4: { en: 'Step 4 is your address. Use the address on your address proof, with the correct 6-digit PIN code.', te: 'దశ 4 మీ చిరునామా. చిరునామా రుజువులో ఉన్న చిరునామా, సరైన 6 అంకెల పిన్ కోడ్ వాడండి.', hi: 'चरण 4 आपका पता है। पते के प्रमाण वाला पता और सही 6 अंकों का पिन कोड लिखें।' },
  5: { en: 'Step 5 is documents. Only the documents shown are needed. Photograph each one flat, in good light, with all four corners visible. You can replace a document later without redoing other steps.', te: 'దశ 5 పత్రాలు. చూపిన పత్రాలు మాత్రమే అవసరం. మంచి వెలుతురులో నాలుగు మూలలు కనిపించేలా ఫోటో తీయండి. తర్వాత ఏ పత్రాన్నైనా మార్చవచ్చు.', hi: 'चरण 5 दस्तावेज़ हैं। केवल दिखाए गए दस्तावेज़ चाहिए। अच्छी रोशनी में चारों कोने दिखाते हुए फ़ोटो लें। बाद में दस्तावेज़ बदल सकते हैं।' },
  6: { en: 'Step 6 links the bank account your contributions come from. The IFSC is printed on your cheque book or passbook.', te: 'దశ 6 లో మీ చందాలు వచ్చే బ్యాంక్ ఖాతాను జోడించండి. IFSC మీ చెక్ బుక్ లేదా పాస్‌బుక్‌లో ఉంటుంది.', hi: 'चरण 6 में वह बैंक खाता जोड़ें जिससे योगदान जाएगा। IFSC चेक बुक या पासबुक पर छपा होता है।' },
  7: { en: 'Step 7 is your nominee — the person who receives your savings if something happens to you. Shares must add up to 100%. A nominee under 18 needs a guardian.', te: 'దశ 7 మీ నామినీ — మీకు ఏదైనా జరిగితే మీ పొదుపు పొందే వ్యక్తి. వాటాలు మొత్తం 100% ఉండాలి. 18 లోపు నామినీకి గార్డియన్ అవసరం.', hi: 'चरण 7 आपका नॉमिनी है — कुछ होने पर आपकी बचत पाने वाला व्यक्ति। हिस्से कुल 100% हों। 18 से कम उम्र के नॉमिनी के लिए अभिभावक ज़रूरी है।' },
  8: { en: 'Step 8 is how your money is invested. If unsure, choose Auto choice — it automatically becomes safer as you get older.', te: 'దశ 8 మీ డబ్బు ఎలా పెట్టుబడి అవుతుందో. ఖచ్చితంగా తెలియకపోతే ఆటో ఎంపిక ఎంచుకోండి — వయస్సు పెరిగే కొద్దీ అది స్వయంగా సురక్షితంగా మారుతుంది.', hi: 'चरण 8 बताता है पैसा कैसे निवेश होगा। निश्चित न हों तो ऑटो विकल्प चुनें — उम्र बढ़ने के साथ यह अपने आप सुरक्षित होता जाता है।' },
  9: { en: 'Step 9 lets you review everything and fix flagged items before paying.', te: 'దశ 9 లో చెల్లించే ముందు అన్నీ చూసి, గుర్తించిన అంశాలు సరిచేయండి.', hi: 'चरण 9 में भुगतान से पहले सब देखें और चिह्नित बातें सुधारें।' },
  10: { en: 'Step 10 is your first contribution. When it succeeds, your PRAN is created. Retrying never charges twice.', te: 'దశ 10 మీ మొదటి చందా. విజయవంతమైతే మీ PRAN వస్తుంది. మళ్ళీ ప్రయత్నించినా రెండుసార్లు డబ్బు తీసుకోదు.', hi: 'चरण 10 आपका पहला योगदान है। सफल होने पर PRAN बनता है। दोबारा प्रयास करने पर दो बार पैसा नहीं कटता।' },
};

// Local curated knowledge base — zero personal/financial data sent to external LLMs.
const KB: KbEntry[] = [
  {
    keywords: ['what is nps', 'nps', 'national pension', 'pension scheme', 'ఎన్‌పిఎస్', 'పెన్షన్', 'पेंशन', 'एनपीएस'],
    intents: ['whatNps'],
    en: 'NPS (National Pension System) is a government-regulated savings scheme for your retirement. You put in small amounts regularly; the money is invested by a pension fund; at 60 you take part as a lump sum and the rest gives you a monthly pension. It is regulated by PFRDA. Returns depend on the market and are not guaranteed.',
    te: 'NPS (నేషనల్ పెన్షన్ సిస్టమ్) మీ పదవీ విరమణ కోసం ప్రభుత్వ నియంత్రిత పొదుపు పథకం. మీరు క్రమం తప్పకుండా చిన్న మొత్తాలు జమ చేస్తారు; పెన్షన్ ఫండ్ పెట్టుబడి పెడుతుంది; 60 ఏళ్లకు కొంత ఒకేసారి తీసుకుని, మిగిలిన దానితో నెలవారీ పెన్షన్ పొందుతారు. PFRDA నియంత్రిస్తుంది. రాబడి మార్కెట్‌పై ఆధారపడుతుంది, హామీ లేదు.',
    hi: 'NPS (राष्ट्रीय पेंशन प्रणाली) सेवानिवृत्ति के लिए सरकार द्वारा विनियमित बचत योजना है। आप नियमित रूप से छोटी राशि जमा करते हैं; पेंशन फंड उसे निवेश करता है; 60 वर्ष पर कुछ हिस्सा एकमुश्त और बाकी से मासिक पेंशन मिलती है। PFRDA इसका नियामक है। रिटर्न बाज़ार पर निर्भर है, गारंटी नहीं।',
  },
  {
    keywords: ['epf', 'pf', 'provident', 'difference', 'ఈపీఎఫ్', 'तुलना', 'ईपीएफ'],
    intents: ['npsVsEpf'],
    en: 'EPF is for salaried employees: you and your employer each put in a fixed share of your salary, and EPFO declares an interest rate each year. NPS is open to any Indian citizen aged 18–70, including self-employed people. NPS money is invested in the market, so returns are not fixed. You can have both.',
    te: 'EPF జీతం పొందే ఉద్యోగుల కోసం: మీరు, మీ యజమాని జీతంలో నిర్ణీత వాటా జమ చేస్తారు; EPFO ఏటా వడ్డీ రేటు ప్రకటిస్తుంది. NPS 18–70 వయస్సు గల ఏ భారతీయ పౌరుడికైనా, స్వయం ఉపాధి వారికీ. NPS డబ్బు మార్కెట్‌లో పెట్టుబడి అవుతుంది కాబట్టి రాబడి స్థిరం కాదు. రెండూ ఉండవచ్చు.',
    hi: 'EPF वेतनभोगी कर्मचारियों के लिए है: आप और नियोक्ता वेतन का तय हिस्सा जमा करते हैं, और EPFO हर साल ब्याज दर घोषित करता है। NPS 18–70 वर्ष के किसी भी भारतीय नागरिक के लिए है, स्व-रोज़गार वालों के लिए भी। NPS का पैसा बाज़ार में निवेश होता है, इसलिए रिटर्न तय नहीं। दोनों रख सकते हैं।',
  },
  {
    keywords: ['tier ii', 'tier 2', 'tier-ii', 'second account', 'withdraw anytime', 'టైర్ 2', 'टियर 2'],
    intents: ['tiers'],
    en: 'Tier I is your main pension account: money stays until retirement, with limited partial withdrawals. Tier II is an optional savings account you can withdraw from any time; you need an active Tier I to open it. Tier II does not carry the same tax benefits.',
    te: 'టైర్ I మీ ప్రధాన పెన్షన్ ఖాతా: పదవీ విరమణ వరకు డబ్బు ఉంటుంది, పరిమిత పాక్షిక ఉపసంహరణలు మాత్రమే. టైర్ II ఐచ్ఛిక పొదుపు ఖాతా — ఎప్పుడైనా తీసుకోవచ్చు; దీనికి సక్రియ టైర్ I అవసరం. టైర్ II కు అదే పన్ను ప్రయోజనాలు ఉండవు.',
    hi: 'टियर I मुख्य पेंशन खाता है: पैसा सेवानिवृत्ति तक रहता है, सीमित आंशिक निकासी के साथ। टियर II वैकल्पिक बचत खाता है जिससे कभी भी निकाल सकते हैं; इसके लिए सक्रिय टियर I ज़रूरी है। टियर II पर वैसे कर लाभ नहीं मिलते।',
  },
  {
    keywords: ['tatkal', 'instant', 'deadline', 'one year', '1 year', 'తత్కాల్', 'तत्काल'],
    intents: ['tatkalDeadline'],
    en: 'Tatkal NPS gives you a PRAN quickly using the KYC your bank already did. After that you must complete your remaining profile details within one year of the PRAN being generated. PensionSetu shows the deadline and what is missing, and can remind you if you agree.',
    te: 'తత్కాల్ NPS మీ బ్యాంక్ ఇప్పటికే చేసిన KYC తో త్వరగా PRAN ఇస్తుంది. తర్వాత PRAN వచ్చిన ఒక సంవత్సరంలోపు మిగిలిన ప్రొఫైల్ వివరాలు పూర్తి చేయాలి. PensionSetu గడువు, మిగిలిన అంశాలు చూపిస్తుంది; మీరు అంగీకరిస్తే గుర్తు చేస్తుంది.',
    hi: 'तत्काल NPS आपके बैंक के पहले से किए KYC से जल्दी PRAN देता है। उसके बाद PRAN बनने के एक साल के भीतर बाकी प्रोफ़ाइल विवरण पूरे करने होते हैं। PensionSetu समय-सीमा और बाकी काम दिखाता है, और सहमति हो तो याद दिलाता है।',
  },
  {
    keywords: ['freeze', 'debit', 'blocked', 'frozen', 'withdrawal stopped', 'నిలిపి', 'రోక', 'रोक', 'फ्रीज़'],
    intents: ['debitFreeze', 'contributeContinue'],
    en: 'If profile details are still incomplete after the one-year window, withdrawals and exit from the account can be frozen (a "debit freeze") until you complete them. Your contributions can continue during this time, and your money stays invested. Completing the missing details removes the restriction.',
    te: 'ఒక సంవత్సరం తర్వాత కూడా ప్రొఫైల్ వివరాలు అసంపూర్ణంగా ఉంటే, అవి పూర్తి చేసే వరకు ఖాతా నుండి ఉపసంహరణ, నిష్క్రమణ నిలిపివేయబడవచ్చు ("డెబిట్ ఫ్రీజ్"). ఈ సమయంలో చందాలు కొనసాగించవచ్చు, డబ్బు పెట్టుబడిలోనే ఉంటుంది. వివరాలు పూర్తి చేస్తే నిషేధం తొలగుతుంది.',
    hi: 'एक साल बाद भी प्रोफ़ाइल अधूरी रहने पर, पूरा होने तक खाते से निकासी और निकास पर रोक ("डेबिट फ़्रीज़") लग सकती है। इस दौरान योगदान जारी रख सकते हैं और पैसा निवेशित रहता है। विवरण पूरे करने पर रोक हट जाती है।',
  },
  {
    keywords: ['pran', 'retirement account number', 'account number', 'ప్రాన్', 'प्रान'],
    en: 'PRAN is your Permanent Retirement Account Number — a 12-digit number that stays with you for life, even if you change jobs or city. Keep it safe and never share OTPs with anyone who asks for it.',
    te: 'PRAN అంటే శాశ్వత పదవీ విరమణ ఖాతా సంఖ్య — ఉద్యోగం, నగరం మారినా జీవితాంతం ఉండే 12 అంకెల సంఖ్య. దాన్ని భద్రంగా ఉంచండి; అడిగిన ఎవరికీ OTP చెప్పవద్దు.',
    hi: 'PRAN आपका स्थायी सेवानिवृत्ति खाता नंबर है — 12 अंकों का नंबर जो नौकरी या शहर बदलने पर भी जीवनभर साथ रहता है। इसे सुरक्षित रखें और माँगने वाले किसी को OTP न बताएँ।',
  },
  {
    keywords: ['cannot', "can't", 'no otp', 'otp not', 'face', 'fingerprint', 'not linked', 'alternative', 'other way', 'OTP రాదు', 'ओटीपी नहीं'],
    intents: ['noOtp'],
    en: 'If OTP or face verification does not work for you, you still have options: DigiLocker, your 14-digit CKYC number, your bank\'s KYC (Tatkal), or uploading your documents for an officer to check. You can also get help at a bank branch or post office that offers NPS, or ask a family member to help with your consent. See the Help page for details.',
    te: 'OTP లేదా ముఖ ధృవీకరణ పని చేయకపోతే ఇతర మార్గాలు ఉన్నాయి: డిజిలాకర్, 14 అంకెల CKYC సంఖ్య, మీ బ్యాంక్ KYC (తత్కాల్), లేదా అధికారి తనిఖీ కోసం పత్రాల అప్‌లోడ్. NPS అందించే బ్యాంక్ శాఖ లేదా పోస్టాఫీసులో సహాయం పొందవచ్చు, లేదా మీ అనుమతితో కుటుంబ సభ్యుని సహాయం తీసుకోవచ్చు.',
    hi: 'OTP या चेहरा सत्यापन काम न करे तो भी विकल्प हैं: डिजीलॉकर, 14 अंकों का CKYC नंबर, आपके बैंक का KYC (तत्काल), या अधिकारी जाँच के लिए दस्तावेज़ अपलोड। NPS सेवा देने वाली बैंक शाखा या डाकघर में मदद ले सकते हैं, या अपनी सहमति से परिवार के सदस्य की मदद ले सकते हैं।',
  },
  {
    keywords: ['simulated', 'fake', 'real', 'demo', 'test service', 'సిమ్యులేట్', 'सिम्युलेटेड'],
    intents: ['simulated'],
    en: 'Services marked "Simulated" are practice versions: they follow the real steps but do not contact UIDAI, CKYC, DigiLocker, banks or the CRA. Nothing is officially verified by them, and no PRAN they show is official.',
    te: '"సిమ్యులేటెడ్" అని గుర్తించిన సేవలు అభ్యాస రూపాలు: నిజమైన దశలనే అనుసరిస్తాయి కానీ UIDAI, CKYC, డిజిలాకర్, బ్యాంకులు లేదా CRA ను సంప్రదించవు. వాటి ద్వారా అధికారిక ధృవీకరణ జరగదు; అవి చూపే PRAN అధికారికం కాదు.',
    hi: '"सिम्युलेटेड" चिह्नित सेवाएँ अभ्यास संस्करण हैं: असली चरणों का पालन करती हैं लेकिन UIDAI, CKYC, डिजीलॉकर, बैंक या CRA से संपर्क नहीं करतीं। इनसे कोई आधिकारिक सत्यापन नहीं होता और दिखाया गया PRAN आधिकारिक नहीं है।',
  },
  {
    keywords: ['documents', 'what do i need', 'need', 'required', 'papers', 'పత్రాలు', 'दस्तावेज़'],
    intents: ['documents'],
    en: 'Usually: an identity and address proof (Aadhaar, passport, voter ID or driving licence) unless verified online, a bank account (cheque or passbook), a recent photo, your signature, and nominee details. If you verify through DigiLocker, CKYC or bank KYC, you need fewer documents. The Start page shows exactly what your route needs.',
    te: 'సాధారణంగా: ఆన్‌లైన్‌లో ధృవీకరించకపోతే గుర్తింపు, చిరునామా రుజువు (ఆధార్, పాస్‌పోర్ట్, ఓటర్ ఐడీ లేదా డ్రైవింగ్ లైసెన్స్), బ్యాంక్ ఖాతా (చెక్ లేదా పాస్‌బుక్), ఇటీవలి ఫోటో, సంతకం, నామినీ వివరాలు. డిజిలాకర్, CKYC లేదా బ్యాంక్ KYC తో తక్కువ పత్రాలు సరిపోతాయి.',
    hi: 'आमतौर पर: ऑनलाइन सत्यापन न होने पर पहचान और पते का प्रमाण (आधार, पासपोर्ट, वोटर आईडी या ड्राइविंग लाइसेंस), बैंक खाता (चेक या पासबुक), हाल की फ़ोटो, हस्ताक्षर और नॉमिनी विवरण। डिजीलॉकर, CKYC या बैंक KYC से कम दस्तावेज़ लगते हैं।',
  },
  {
    keywords: ['replace', 'wrong document', 'change document', 'upload again', 'మార్చు', 'बदलें'],
    intents: ['replaceDoc'],
    en: 'You can replace any document at any time before submission: open the Documents step and upload the new one. Only that document changes — everything else you completed stays saved.',
    te: 'సమర్పణకు ముందు ఎప్పుడైనా ఏ పత్రాన్నైనా మార్చవచ్చు: పత్రాల దశ తెరిచి కొత్తది అప్‌లోడ్ చేయండి. ఆ పత్రం మాత్రమే మారుతుంది — మిగిలినవన్నీ సేవ్ అయి ఉంటాయి.',
    hi: 'जमा करने से पहले कभी भी कोई दस्तावेज़ बदल सकते हैं: दस्तावेज़ चरण खोलें और नया अपलोड करें। केवल वही दस्तावेज़ बदलता है — बाकी सब सहेजा रहता है।',
  },
  {
    keywords: ['annuity', 'pension amount', 'monthly pension', 'lump sum', 'at 60', 'retire', 'యాన్యుటీ', 'वार्षिकी'],
    en: 'At retirement, part of your NPS savings can be taken as a lump sum and the rest buys an annuity — a plan that pays you a monthly pension for life. The exact split and limits are set by PFRDA rules; please check the official NPS website for the current rules.',
    te: 'పదవీ విరమణలో మీ NPS పొదుపులో కొంత ఒకేసారి తీసుకోవచ్చు; మిగిలినది యాన్యుటీ కొనుగోలుకు — జీవితాంతం నెలవారీ పెన్షన్ ఇచ్చే పథకం. ఖచ్చితమైన విభజన PFRDA నియమాల ప్రకారం; ప్రస్తుత నియమాల కోసం అధికారిక NPS వెబ్‌సైట్ చూడండి.',
    hi: 'सेवानिवृत्ति पर NPS बचत का कुछ हिस्सा एकमुश्त ले सकते हैं और बाकी से वार्षिकी (एन्युटी) खरीदी जाती है — जो जीवनभर मासिक पेंशन देती है। सटीक अनुपात PFRDA नियम तय करते हैं; मौजूदा नियम आधिकारिक NPS वेबसाइट पर देखें।',
  },
  {
    keywords: ['dob', 'birth', 'year', '1985', '1986', 'mismatch', 'పుట్టిన', 'जन्म'],
    en: 'If the birth year on your form differs from your ID document, open "Fix Before Submitting", verify the correct date against your document, update Step 3 or upload a clearer document, or request human officer review. PensionSetu never silently overwrites identity data.',
    te: 'ఫారమ్‌లోని పుట్టిన సంవత్సరం మీ ఐడీ పత్రంతో సరిపోలకపోతే, "సమర్పించే ముందు సరిదిద్దండి" తెరిచి సరైన తేదీని దశ 3 లో సవరించండి లేదా అధికారి సమీక్ష కోరండి. PensionSetu మీ అనుమతి లేకుండా వివరాలను మార్చదు.',
    hi: 'यदि फ़ॉर्म का जन्म वर्ष आपके आईडी दस्तावेज़ से मेल नहीं खाता, तो "जमा करने से पहले सुधारें" खोलें और चरण 3 में सुधारें या अधिकारी समीक्षा का अनुरोध करें। PensionSetu चुपचाप डेटा नहीं बदलता।',
  },
  {
    keywords: ['minor', 'guardian', 'nominee', 'child', '18', 'నామినీ', 'గార్డియన్', 'नॉमिनी', 'अभिभावक'],
    intents: ['minorNominee', 'nomineeShare', 'whatNominee'],
    en: 'When a nominee is under 18 years old, PensionSetu automatically calculates their age and requires guardian details (name, relationship, and date of birth). This prevents avoidable rejection during officer verification.',
    te: 'నామినీ వయస్సు 18 సంవత్సరాల లోపు ఉంటే, PensionSetu స్వయంచాలకంగా గార్డియన్ వివరాలను (పేరు, సంబంధం, పుట్టిన తేదీ) తప్పనిసరి చేస్తుంది.',
    hi: 'जब नॉमिनी 18 वर्ष से कम उम्र का होता है, तो PensionSetu स्वतः उसकी आयु की गणना करके अभिभावक विवरण अनिवार्य करता है।',
  },
  {
    keywords: ['blur', 'blurry', 'glare', 'dark', 'crop', 'quality', 'ocr', 'tesseract', 'scan', 'స్కాన్', 'మసక', 'धुंधला'],
    intents: ['docTips'],
    en: 'Document checks run locally inside your browser using a Web Worker and Tesseract.js. Place the document flat on a well-lit surface, avoid overhead flash glare, and keep all four corners inside the frame. OCR is strictly an entry aid and never proof of authenticity.',
    te: 'డాక్యుమెంట్ తనిఖీలు మీ బ్రౌజర్‌లోనే జరుగుతాయి. డాక్యుమెంట్‌ను మంచి వెలుతురులో నేరుగా ఉంచి, నాలుగు మూలలు కనిపించేలా ఫోటో తీయండి.',
    hi: 'दस्तावेज़ जाँच आपके ब्राउज़र में स्थानीय रूप से चलती है। अच्छी रोशनी में चारों कोनों को फ़्रेम में रखें। OCR केवल प्रविष्टि सहायता है, प्रामाणिकता का प्रमाण नहीं।',
  },
  {
    keywords: ['kyc', 'aadhaar', 'digilocker', 'ckyc', 'bank', 'otp', 'ఆధార్', 'आधार'],
    intents: ['kycWhich'],
    en: 'Choose Aadhaar, DigiLocker or CKYC to verify your identity electronically and skip uploading ID and address proof. If none of these work for you, choose manual upload and a verification officer will review your documents. Enter your Aadhaar or CKYC number only in the KYC step, never in this chat, and never share an OTP with anyone.',
    te: 'ఆధార్, డిజిలాకర్ లేదా CKYC ఎంచుకుంటే ఐడీ, చిరునామా పత్రాలు అప్‌లోడ్ చేయనవసరం లేదు. లేకపోతే మాన్యువల్ అప్‌లోడ్ ఎంచుకోండి. మీ ఆధార్ నంబర్‌ను KYC దశలో మాత్రమే నమోదు చేయండి, ఈ చాట్‌లో కాదు. OTP ఎవరితోనూ పంచుకోవద్దు.',
    hi: 'आधार, डिजीलॉकर या CKYC चुनने पर पहचान और पते का प्रमाण अपलोड नहीं करना पड़ता। अन्यथा मैनुअल अपलोड चुनें। आधार नंबर केवल KYC चरण में दर्ज करें, इस चैट में नहीं। OTP किसी के साथ साझा न करें।',
  },
  {
    keywords: ['offline', 'network', 'internet', 'disconnect', 'resume', 'save', 'checkpoint', 'ఇంటర్నెట్', 'ऑफ़लाइन'],
    intents: ['saveProgress'],
    en: 'If connectivity drops, PensionSetu keeps your unsaved edits in memory (never storing KYC data in browser caches) and shows the last confirmed server checkpoint. Once online, pending checkpoints sync safely using idempotency keys.',
    te: 'ఇంటర్నెట్ పోతే మీ మార్పులు మెమరీలో భద్రంగా ఉంటాయి మరియు చివరి సర్వర్ చెక్‌పాయింట్ చూపబడుతుంది. కనెక్షన్ తిరిగి వచ్చినప్పుడు సురక్షితంగా సింక్ అవుతుంది.',
    hi: 'इंटरनेट जाने पर बदलाव मेमोरी में सुरक्षित रहते हैं और अंतिम सर्वर चेकपॉइंट दिखता है। पुनः जुड़ने पर यह सुरक्षित रूप से सिंक होता है।',
  },
  {
    keywords: ['score', 'readiness', 'percent', 'complete', 'సిద్ధత', 'तत्परता'],
    intents: ['readiness'],
    en: 'The 0–100 Readiness Score transparently shows how many applicable requirements are complete. It is strictly a completeness indicator — never a probability of government approval.',
    te: '0–100 సిద్ధత స్కోరు మీ దరఖాస్తు పూర్తి స్థాయిని మాత్రమే చూపుతుంది; ఇది ప్రభుత్వ ఆమోద సంభావ్యత కాదు.',
    hi: '0–100 तत्परता स्कोर केवल पूर्णता का संकेतक है — यह सरकारी स्वीकृति की संभावना नहीं है।',
  },
  {
    keywords: ['privacy', 'security', 'encrypt', 'data', 'safe', 'గోప్యత', 'सुरक्षा'],
    intents: ['privacy'],
    en: 'Sensitive fields are encrypted in the database, documents live in private storage outside the web root, audit logs redact personal payloads, and zero KYC records are stored in localStorage, IndexedDB, or service worker caches.',
    te: 'సున్నితమైన వివరాలు డేటాబేస్‌లో ఎన్‌క్రిప్ట్ చేయబడతాయి మరియు డాక్యుమెంట్లు ప్రైవేట్ నిల్వలో ఉంటాయి. బ్రౌజర్ క్యాష్‌లో KYC డేటా సేవ్ చేయబడదు.',
    hi: 'संवेदनशील फ़ील्ड डेटाबेस में एन्क्रिप्ट होते हैं और दस्तावेज़ निजी भंडारण में रहते हैं। ब्राउज़र कैश में कोई KYC डेटा नहीं रखा जाता।',
  },
  {
    keywords: ['tier', 'fund', 'equity', 'allocation', 'active', 'auto', '100', 'పెట్టుబడి', 'निवेश'],
    intents: ['fundChoice'],
    en: 'Tier I is the primary retirement account and Tier II is optional. In Active choice, Equity + Corporate Debt + Govt Securities + Alternative Assets must add up to exactly 100%. Returns are market-linked and not guaranteed.',
    te: 'టైర్ I ప్రధాన పదవీ విరమణ ఖాతా, టైర్ II ఐచ్ఛికం. యాక్టివ్ ఎంపికలో అన్ని కేటాయింపుల మొత్తం సరిగ్గా 100% ఉండాలి.',
    hi: 'टियर I मुख्य खाता है और टियर II वैकल्पिक। सक्रिय विकल्प में कुल आवंटन ठीक 100% होना चाहिए।',
  },
  {
    keywords: ['pran', 'payment', 'submit', 'pdf', 'acknowledgement', 'రసీదు', 'पावती'],
    en: 'In Step 10 you pay your initial contribution. Retrying after a network error never charges you twice. Once payment succeeds your PRAN is issued and you can download a PDF acknowledgement.',
    te: 'దశ 10 లో మొదటి చందా చెల్లించండి. నెట్‌వర్క్ లోపం తర్వాత మళ్ళీ ప్రయత్నించినా రెండుసార్లు డబ్బు తీసుకోబడదు. చెల్లింపు పూర్తయ్యాక మీ PRAN మరియు PDF రసీదు అందుబాటులో ఉంటాయి.',
    hi: 'चरण 10 में प्रारंभिक अंशदान जमा करें। नेटवर्क त्रुटि के बाद दोबारा प्रयास करने पर दो बार शुल्क नहीं लगता। भुगतान सफल होने पर PRAN और PDF पावती मिलती है।',
  },
  {
    keywords: ['officer', 'review', 'correction', 'status', 'track', 'అధికారి', 'स्थिति'],
    intents: ['statusMeaning', 'correction'],
    en: 'If something needs a closer look, a verification officer reviews your application. You will be notified if a correction is needed; fix it from the Track page and resubmit. You can follow every status change on the Track page.',
    te: 'అవసరమైతే ధృవీకరణ అధికారి మీ దరఖాస్తును సమీక్షిస్తారు. సవరణ అవసరమైతే మీకు తెలియజేయబడుతుంది. ట్రాక్ పేజీలో ప్రతి స్థితి మార్పును చూడవచ్చు.',
    hi: 'आवश्यकता होने पर सत्यापन अधिकारी आपके आवेदन की समीक्षा करते हैं। सुधार की ज़रूरत होने पर आपको सूचित किया जाएगा। ट्रैक पेज पर हर स्थिति देखें।',
  },
];

const GUARD_RETURNS: Record<AppLang, string> = {
  en: 'I cannot promise any return. NPS money is invested in the market, so the value can go up or down. The calculator on the Learn page shows illustrations only.',
  te: 'నేను ఏ రాబడికీ హామీ ఇవ్వలేను. NPS డబ్బు మార్కెట్‌లో పెట్టుబడి అవుతుంది, విలువ పెరగవచ్చు లేదా తగ్గవచ్చు. "తెలుసుకోండి" పేజీలోని కాలిక్యులేటర్ కేవలం ఉదాహరణ మాత్రమే.',
  hi: 'मैं किसी रिटर्न की गारंटी नहीं दे सकता। NPS का पैसा बाज़ार में निवेश होता है, मूल्य घट-बढ़ सकता है। सीखें पेज का कैलकुलेटर केवल उदाहरण दिखाता है।',
};
const GUARD_APPROVE: Record<AppLang, string> = {
  en: 'I cannot approve KYC or applications. PensionSetu checks that your application is complete; official KYC approval is done by the authorised agencies, and a verification officer reviews anything unclear.',
  te: 'నేను KYC లేదా దరఖాస్తులను ఆమోదించలేను. PensionSetu మీ దరఖాస్తు పూర్తిగా ఉందో లేదో తనిఖీ చేస్తుంది; అధికారిక KYC ఆమోదం అధీకృత సంస్థలు చేస్తాయి, అస్పష్టమైనవి అధికారి సమీక్షిస్తారు.',
  hi: 'मैं KYC या आवेदन स्वीकृत नहीं कर सकता। PensionSetu जाँचता है कि आवेदन पूरा है; आधिकारिक KYC स्वीकृति अधिकृत संस्थाएँ करती हैं, और अस्पष्ट बातें अधिकारी देखते हैं।',
};

function explainIssue(ctx: AssistantContext, lang: AppLang, intent?: string): string | null {
  if (!ctx.issue) return null;
  const why: Record<AppLang, string> = {
    en: 'Why it matters: official KYC checks compare your form with your records. A mismatch can get the application returned, so fixing it now saves time.',
    te: 'ఎందుకు ముఖ్యం: అధికారిక KYC తనిఖీ మీ ఫారమ్‌ను మీ రికార్డులతో పోలుస్తుంది. తేడా ఉంటే దరఖాస్తు తిరిగి రావచ్చు; ఇప్పుడే సరిచేస్తే సమయం ఆదా.',
    hi: 'यह क्यों ज़रूरी है: आधिकारिक KYC जाँच आपके फ़ॉर्म को रिकॉर्ड से मिलाती है। अंतर होने पर आवेदन लौट सकता है, इसलिए अभी सुधारना समय बचाता है।',
  };
  const officer: Record<AppLang, string> = {
    en: 'If your form is correct and the record is wrong, tap "Ask an officer to check". A person will review it — it is not a rejection.',
    te: 'మీ ఫారమ్ సరైనది, రికార్డు తప్పు అయితే "అధికారిని తనిఖీ చేయమనండి" నొక్కండి. ఒక వ్యక్తి సమీక్షిస్తారు — ఇది తిరస్కరణ కాదు.',
    hi: 'यदि आपका फ़ॉर्म सही है और रिकॉर्ड गलत, तो "अधिकारी से जाँच कराएँ" दबाएँ। एक व्यक्ति समीक्षा करेगा — यह अस्वीकृति नहीं है।',
  };
  if (intent === 'whyMatters') return why[lang];
  if (intent === 'askOfficer') return officer[lang];
  return [ctx.issue.message, ctx.issue.suggestion, why[lang]].filter(Boolean).join(' ');
}

export function askSetuAssistant(question: string, lang: AppLang, ctx: AssistantContext = {}): string {
  const q = question.toLowerCase();
  const intent = ctx.intent;

  // Context-aware intents from suggestion chips.
  if (intent && ['explainIssue', 'whyMatters', 'askOfficer'].includes(intent)) {
    const answer = explainIssue(ctx, lang, intent);
    if (answer) return answer;
  }
  if (intent === 'thisStep' && ctx.step && STEP_HELP[ctx.step]) return STEP_HELP[ctx.step][lang];
  if (intent === 'returns') return GUARD_RETURNS[lang];
  if (intent) {
    const byIntent = KB.find((e) => e.intents?.includes(intent));
    if (byIntent) return byIntent[lang];
  }

  // Warn immediately if user appears to paste a real-looking 12-digit ID or PAN
  if (/\b\d{4}\s?\d{4}\s?\d{4}\b/.test(q) || /\b[a-z]{5}\d{4}[a-z]\b/i.test(q)) {
    return lang === 'te'
      ? 'భద్రతా హెచ్చరిక: దయచేసి నిజమైన గుర్తింపు సంఖ్యలను చాట్‌లో టైప్ చేయవద్దు. KYC దశలో మాత్రమే నమోదు చేయండి.'
      : lang === 'hi'
        ? 'सुरक्षा चेतावनी: कृपया असली पहचान संख्या टाइप न करें। इन्हें केवल KYC चरण में दर्ज करें।'
        : 'Privacy warning: Please do not type real ID numbers into Setu Assistant. Enter them only in the KYC step of your application.';
  }

  // Guardrails: never promise returns, never claim to approve anything.
  if (/(guarantee|assured|how much return|sure return|గ్యారంటీ|హామీ|गारंटी|पक्का रिटर्न)/i.test(q)) return GUARD_RETURNS[lang];
  if (/(approve|approval|pass my kyc|accept my application|ఆమోదించు|स्वीकृत कर)/i.test(q)) return GUARD_APPROVE[lang];

  // "Explain this error / this step" while working on the application.
  if (/(this error|my error|this problem|what is wrong|mismatch here|ఈ లోపం|यह त्रुटि|क्या गलत)/i.test(q)) {
    const answer = explainIssue(ctx, lang);
    if (answer) return answer;
  }
  if (/(this step|what to do|what should i do|ఈ దశ|ఏమి చేయాలి|यह चरण|क्या करें)/i.test(q) && ctx.step && STEP_HELP[ctx.step]) {
    return STEP_HELP[ctx.step][lang];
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

  if (ctx.step && STEP_HELP[ctx.step] && lang !== 'en') return STEP_HELP[ctx.step][lang];
  if (lang === 'te') {
    return 'నన్ను NPS, టైర్ I/II, తత్కాల్ గడువు, KYC మార్గాలు, పుట్టిన తేదీ సరిపోలిక, మైనర్ నామినీ గార్డియన్ నియమం, ఆన్-డివైస్ OCR, ఆఫ్‌లైన్ సేవ్ లేదా సిద్ధత స్కోరు గురించి అడగండి.';
  }
  if (lang === 'hi') {
    return 'मुझसे NPS, टियर I/II, तत्काल समय-सीमा, KYC मार्ग, जन्म तिथि अंतर, नाबालिग नॉमिनी अभिभावक नियम, ऑन-डिवाइस OCR, ऑफ़लाइन सेव या तत्परता स्कोर के बारे में पूछें।';
  }
  if (ctx.step && STEP_HELP[ctx.step]) return STEP_HELP[ctx.step][lang];
  return 'I can explain NPS, Tier I and II, NPS vs EPF, what documents you need, Tatkal NPS and its one-year deadline, verification options if OTP does not work, nominee rules, and any error on your application. I only use verified information and cannot approve KYC or promise returns.';
}
