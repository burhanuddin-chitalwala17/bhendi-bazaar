import { CHAT_LANGUAGE, type ChatLanguage, type ChatSentence } from "@server/listing/chat/chat.types";

/**
 * Every sentence the chat says as a line of its own, in the five languages (listing-chat D8, Q15), each a key. A `{token}` is
 * filled by `fill`; every language holds the same tokens (the unit test says so). Cards, chips, buttons and the facts' own names
 * stay in English. Written by the build, not by a native reader: it must be read by someone who reads each language before
 * release (owner-run release item 5, "the five-language check"); see handoff/listing-chat-u6.md.
 */

/** The sentences only the device says: they are never stored, so the server's closed set does not name them. */
export const DEVICE_SENTENCE = {
  SAVED: "saved",
  SAVED_ON_SALE: "savedOnSale",
  UNDONE: "undone",
  WRITTEN: "written",
  WRITTEN_ONE: "writtenOne",
  ON_SALE_LINE: "onSaleLine",
  OPENED_NONE: "openedNone",
  READING: "readingMessage",
  GAVE_UP: "gaveUp",
  NO_MATCH: "noMatch",
  READ_BACK: "readBack",
  CHANGE_FIELD: "changeField",
  FIELD_NAME: "fieldName",
  FIELD_DESCRIPTION: "fieldDescription",
  FIELD_KEY_FEATURES: "fieldKeyFeatures",
  NUMBERS_NONE: "numbersNone",
  NUMBERS_DIGITS: "numbersDigits",
  UNUSUAL: "unusual",
  COPIED: "copied",
  UNCHECKED: "unchecked",
  ALREADY_ON_SALE: "alreadyOnSale",
  PUT_FAILED: "putFailed",
  MARKET_OPTIONAL: "marketOptional",
  MARKET_ON_SALE: "marketOnSale",
  MARKET_SAVED_DRAFT: "marketSavedDraft",
  MARKET_SENDING: "marketSending",
  MARKET_SEND_FAILED: "marketSendFailed",
  MARKET_TURNED_DOWN: "marketTurnedDown",
  MARKET_READY: "marketReady",
  MARKET_UNREAD: "marketUnread",
  CONTACT_LEFT_OUT: "contactLeftOut",
  NUMBERS_LATER: "numbersLater",
  MARKET_KEPT: "marketKept",
} as const;
export type DeviceSentence = (typeof DEVICE_SENTENCE)[keyof typeof DEVICE_SENTENCE];
export type SentenceKey = ChatSentence | DeviceSentence;

export type SentenceWords = Record<ChatLanguage, string>;
const { EN, HI, GU, UR, HINGLISH } = CHAT_LANGUAGE;

export const CHAT_SENTENCES: Record<SentenceKey, SentenceWords> = {
  openedNew: {
    [EN]: "Let's list your product. Add a few photos — the front, the back, a close-up, and the label if it has one.\nThen tell me about it in your own words — English, Hindi, Gujarati, Urdu or Hinglish. Type it or speak it.",
    [HI]: "आइए आपका प्रोडक्ट लिस्ट करते हैं। कुछ फ़ोटो जोड़िए — आगे का, पीछे का, पास से एक फ़ोटो, और लेबल अगर हो तो।\nफिर अपने शब्दों में इसके बारे में बताइए — अंग्रेज़ी, हिंदी, गुजराती, उर्दू या हिंग्लिश में। लिखिए या बोलिए।",
    [GU]: "ચાલો તમારું પ્રોડક્ટ લિસ્ટ કરીએ. થોડા ફોટા ઉમેરો — આગળનો, પાછળનો, નજીકથી એક ફોટો, અને લેબલ હોય તો તે.\nપછી તમારા પોતાના શબ્દોમાં એના વિશે કહો — અંગ્રેજી, હિન્દી, ગુજરાતી, ઉર્દૂ કે હિંગ્લિશમાં. લખો અથવા બોલો.",
    [UR]: "آئیے آپ کا پروڈکٹ لسٹ کرتے ہیں۔ کچھ تصویریں شامل کریں — سامنے کی، پیچھے کی، قریب سے ایک تصویر، اور لیبل اگر ہو تو۔\nپھر اپنے الفاظ میں اس کے بارے میں بتائیں — انگریزی، ہندی، گجراتی، اردو یا ہنگلش میں۔ لکھیے یا بولیے۔",
    [HINGLISH]: "Chaliye aapka product list karte hain. Kuch photos add kijiye — aage ka, peeche ka, ek close-up, aur label agar ho to.\nPhir apne words mein iske baare mein bataiye — English, Hindi, Gujarati, Urdu ya Hinglish mein. Type kijiye ya boliye.",
  },
  openedExisting: {
    [EN]: "Here's what buyers still want to know about this product",
    [HI]: "इस प्रोडक्ट के बारे में खरीदार अब भी यह जानना चाहते हैं",
    [GU]: "આ પ્રોડક્ટ વિશે ખરીદદારો હજુ આ જાણવા માગે છે",
    [UR]: "اس پروڈکٹ کے بارے میں خریدار اب بھی یہ جاننا چاہتے ہیں",
    [HINGLISH]: "Is product ke baare mein buyers ab bhi yeh jaanna chahte hain",
  },
  ready: {
    [EN]: "That's everything buyers on Bhendi-Bazaar.Com need. Your product is ready.",
    [HI]: "खरीदारों को Bhendi-Bazaar.Com पर जो कुछ चाहिए, वह सब हो गया। आपका प्रोडक्ट तैयार है।",
    [GU]: "Bhendi-Bazaar.Com પરના ખરીદદારોને જે જોઈએ તે બધું થઈ ગયું. તમારું પ્રોડક્ટ તૈયાર છે.",
    [UR]: "Bhendi-Bazaar.Com کے خریداروں کو جو کچھ چاہیے وہ سب ہو گیا۔ آپ کا پروڈکٹ تیار ہے۔",
    [HINGLISH]: "Bhendi-Bazaar.Com ke buyers ko jo kuch chahiye, woh sab ho gaya. Aapka product ready hai.",
  },
  offTopic: {
    [EN]: "I can help with this product's listing — for anything else, use Help.",
    [HI]: "इस प्रोडक्ट की लिस्टिंग में मदद के लिए मैं यहाँ हूँ — बाकी किसी भी बात के लिए Help देखिए।",
    [GU]: "આ પ્રોડક્ટની લિસ્ટિંગમાં મદદ માટે હું અહીં છું — બીજી કોઈ પણ બાબત માટે Help વાપરો.",
    [UR]: "اس پروڈکٹ کی لسٹنگ میں مدد کے لیے میں یہاں ہوں — باقی کسی بھی بات کے لیے Help استعمال کریں۔",
    [HINGLISH]: "Is product ki listing mein madad ke liye main yahaan hoon — baaki kisi bhi cheez ke liye Help use kijiye.",
  },
  saved: {
    [EN]: "Saved: {facts}.",
    [HI]: "सेव हुआ: {facts}।",
    [GU]: "સેવ થયું: {facts}.",
    [UR]: "محفوظ ہو گیا: {facts}۔",
    [HINGLISH]: "Save ho gaya: {facts}.",
  },
  savedOnSale: {
    [EN]: "Saved — buyers see it now.",
    [HI]: "सेव हो गया — खरीदार अभी इसे देख सकते हैं।",
    [GU]: "સેવ થઈ ગયું — ખરીદદારો હવે તે જોઈ શકે છે.",
    [UR]: "محفوظ ہو گیا — خریدار اب اسے دیکھ سکتے ہیں۔",
    [HINGLISH]: "Save ho gaya — buyers ab ise dekh sakte hain.",
  },
  undone: {
    [EN]: "Undone — {facts} back as they were.",
    [HI]: "वापस किया — {facts} पहले जैसे हो गए।",
    [GU]: "પાછું લીધું — {facts} પહેલાં જેવા થઈ ગયા.",
    [UR]: "واپس کر دیا — {facts} پہلے جیسے ہو گئے۔",
    [HINGLISH]: "Undo ho gaya — {facts} pehle jaise ho gaye.",
  },
  written: {
    [EN]: "{n} fields written for you · not checked yet",
    [HI]: "{n} फ़ील्ड आपके लिए लिखे गए · अभी जाँचे नहीं गए",
    [GU]: "{n} ફીલ્ડ તમારા માટે લખાયા · હજી તપાસ્યા નથી",
    [UR]: "{n} فیلڈ آپ کے لیے لکھے گئے · ابھی جانچے نہیں گئے",
    [HINGLISH]: "{n} fields aapke liye likhe gaye · abhi check nahi hue",
  },
  writtenOne: {
    [EN]: "1 field written for you · not checked yet",
    [HI]: "1 फ़ील्ड आपके लिए लिखा गया · अभी जाँचा नहीं गया",
    [GU]: "1 ફીલ્ડ તમારા માટે લખાયું · હજી તપાસ્યું નથી",
    [UR]: "1 فیلڈ آپ کے لیے لکھا گیا · ابھی جانچا نہیں گیا",
    [HINGLISH]: "1 field aapke liye likha gaya · abhi check nahi hua",
  },
  onSaleLine: {
    [EN]: "It's on sale on Bhendi-Bazaar.Com.",
    [HI]: "यह Bhendi-Bazaar.Com पर बिक्री के लिए चालू है।",
    [GU]: "આ Bhendi-Bazaar.Com પર વેચાણ માટે ચાલુ છે.",
    [UR]: "یہ Bhendi-Bazaar.Com پر فروخت کے لیے چالو ہے۔",
    [HINGLISH]: "Yeh Bhendi-Bazaar.Com par sale ke liye chalu hai.",
  },
  openedNone: {
    [EN]: "This product has everything buyers usually ask. To change something, tap Change on any answer, or switch to the form.",
    [HI]: "इस प्रोडक्ट में वह सब है जो खरीदार आमतौर पर पूछते हैं। कुछ बदलना हो तो किसी भी जवाब पर Change दबाइए, या फ़ॉर्म पर जाइए।",
    [GU]: "આ પ્રોડક્ટમાં ખરીદદારો સામાન્ય રીતે પૂછે તે બધું છે. કંઈ બદલવું હોય તો કોઈ પણ જવાબ પર Change દબાવો, અથવા ફોર્મ પર જાઓ.",
    [UR]: "اس پروڈکٹ میں وہ سب کچھ ہے جو خریدار عموماً پوچھتے ہیں۔ کچھ بدلنا ہو تو کسی بھی جواب پر Change دبائیں، یا فارم پر جائیں۔",
    [HINGLISH]: "Is product mein woh sab hai jo buyers aam taur par poochhte hain. Kuch badalna ho to kisi bhi answer par Change dabaiye, ya form par jaiye.",
  },
  readingMessage: {
    [EN]: "Reading your message…",
    [HI]: "आपका संदेश पढ़ रहे हैं…",
    [GU]: "તમારો સંદેશ વાંચી રહ્યા છીએ…",
    [UR]: "آپ کا پیغام پڑھ رہے ہیں…",
    [HINGLISH]: "Aapka message padh rahe hain…",
  },
  gaveUp: {
    [EN]: "I couldn't read that just now. Tap an answer above, or try again.",
    [HI]: "अभी इसे पढ़ा नहीं जा सका। ऊपर कोई जवाब चुनिए, या फिर से कोशिश कीजिए।",
    [GU]: "હમણાં આ વાંચી શકાયું નહીં. ઉપર કોઈ જવાબ પસંદ કરો, અથવા ફરી પ્રયત્ન કરો.",
    [UR]: "ابھی اسے پڑھا نہیں جا سکا۔ اوپر کوئی جواب چنیں، یا دوبارہ کوشش کریں۔",
    [HINGLISH]: "Abhi ise padha nahi ja saka. Upar koi answer chuniye, ya phir se try kijiye.",
  },
  noMatch: {
    [EN]: "I couldn't match that to {question}. Pick one of these, or say it another way.",
    [HI]: "इसे {question} से मिलाया नहीं जा सका। इनमें से कोई चुनिए, या किसी और तरह से बताइए।",
    [GU]: "આને {question} સાથે મેળવી શકાયું નહીં. આમાંથી કોઈ પસંદ કરો, અથવા બીજી રીતે કહો.",
    [UR]: "اسے {question} سے ملایا نہیں جا سکا۔ ان میں سے کوئی چنیں، یا کسی اور طرح بتائیں۔",
    [HINGLISH]: "Ise {question} se match nahi kiya ja saka. Inmein se koi chuniye, ya kisi aur tarah se bataiye.",
  },
  readBack: {
    [EN]: "{fact}: {answer}?",
    [HI]: "{fact}: {answer}?",
    [GU]: "{fact}: {answer}?",
    [UR]: "{fact}: {answer}؟",
    [HINGLISH]: "{fact}: {answer}?",
  },
  changeField: {
    [EN]: "Change the {field} to \"{text}\"?",
    [HI]: "{field} बदलकर \"{text}\" करें?",
    [GU]: "{field} બદલીને \"{text}\" કરવું?",
    [UR]: "{field} بدل کر \"{text}\" کریں؟",
    [HINGLISH]: "{field} badalkar \"{text}\" kar dein?",
  },
  fieldName: { [EN]: "name", [HI]: "नाम", [GU]: "નામ", [UR]: "نام", [HINGLISH]: "naam" },
  fieldDescription: { [EN]: "description", [HI]: "विवरण", [GU]: "વર્ણન", [UR]: "تفصیل", [HINGLISH]: "description" },
  fieldKeyFeatures: { [EN]: "key features", [HI]: "मुख्य खूबियाँ", [GU]: "મુખ્ય વિશેષતાઓ", [UR]: "اہم خصوصیات", [HINGLISH]: "key features" },
  numbersNone: {
    [EN]: "I didn't find a number. Type the price in rupees, like 899.",
    [HI]: "कोई संख्या नहीं मिली। कीमत रुपयों में लिखिए, जैसे 899।",
    [GU]: "કોઈ સંખ્યા મળી નહીં. કિંમત રૂપિયામાં લખો, જેમ કે 899.",
    [UR]: "کوئی عدد نہیں ملا۔ قیمت روپے میں لکھیں، جیسے 899۔",
    [HINGLISH]: "Koi number nahi mila. Price rupees mein likhiye, jaise 899.",
  },
  numbersDigits: {
    [EN]: "Please type the price as digits, like 899.",
    [HI]: "कृपया कीमत अंकों में लिखिए, जैसे 899।",
    [GU]: "કૃપા કરીને કિંમત અંકોમાં લખો, જેમ કે 899.",
    [UR]: "براہِ کرم قیمت ہندسوں میں لکھیں، جیسے 899۔",
    [HINGLISH]: "Kripya price digits mein likhiye, jaise 899.",
  },
  unusual: {
    [EN]: "{x} is unusual for {category}. Type it again to be sure.",
    [HI]: "{category} के लिए {x} असामान्य है। पक्का करने के लिए इसे फिर से लिखिए।",
    [GU]: "{category} માટે {x} અસામાન્ય છે. ખાતરી માટે તેને ફરી લખો.",
    [UR]: "{category} کے لیے {x} غیر معمولی ہے۔ یقین کے لیے اسے دوبارہ لکھیں۔",
    [HINGLISH]: "{category} ke liye {x} unusual hai. Pakka karne ke liye ise phir se likhiye.",
  },
  contactLeftOut: {
    [EN]: "I left out contact details — buyers reach you through Bhendi-Bazaar.Com.",
    [HI]: "मैंने संपर्क की जानकारी हटा दी है — खरीदार आप तक Bhendi-Bazaar.Com के ज़रिए पहुँचते हैं।",
    [GU]: "મેં સંપર્કની વિગતો કાઢી નાખી છે — ખરીદદારો તમારા સુધી Bhendi-Bazaar.Com દ્વારા પહોંચે છે.",
    [UR]: "میں نے رابطے کی تفصیلات ہٹا دی ہیں — خریدار آپ تک Bhendi-Bazaar.Com کے ذریعے پہنچتے ہیں۔",
    [HINGLISH]: "Maine contact details hata di hain — buyers aap tak Bhendi-Bazaar.Com ke through pahunchte hain.",
  },
  copied: {
    [EN]: "Copied {k} answers from {name}.",
    [HI]: "{name} से {k} जवाब कॉपी हुए।",
    [GU]: "{name} માંથી {k} જવાબ કૉપિ થયા.",
    [UR]: "{name} سے {k} جواب کاپی ہو گئے۔",
    [HINGLISH]: "{name} se {k} answers copy ho gaye.",
  },
  unchecked: {
    [EN]: "{n} things we wrote for you haven't been checked.",
    [HI]: "आपके लिए लिखी गई {n} बातें अभी जाँची नहीं गई हैं।",
    [GU]: "તમારા માટે લખેલી {n} બાબતો હજી તપાસાઈ નથી.",
    [UR]: "آپ کے لیے لکھی گئی {n} باتیں ابھی جانچی نہیں گئیں۔",
    [HINGLISH]: "Aapke liye likhi gayi {n} baatein abhi check nahi hui hain.",
  },
  alreadyOnSale: {
    [EN]: "This is already on sale.",
    [HI]: "यह पहले से बिक्री के लिए चालू है।",
    [GU]: "આ પહેલેથી વેચાણ માટે ચાલુ છે.",
    [UR]: "یہ پہلے سے فروخت کے لیے چالو ہے۔",
    [HINGLISH]: "Yeh pehle se sale par hai.",
  },
  putFailed: {
    [EN]: "Couldn't put it on sale just now. Your draft is saved. Try again.",
    [HI]: "अभी इसे बिक्री के लिए चालू नहीं किया जा सका। आपका ड्राफ़्ट सेव है। फिर से कोशिश कीजिए।",
    [GU]: "હમણાં તેને વેચાણ માટે ચાલુ કરી શકાયું નહીં. તમારો ડ્રાફ્ટ સેવ છે. ફરી પ્રયત્ન કરો.",
    [UR]: "ابھی اسے فروخت کے لیے چالو نہیں کیا جا سکا۔ آپ کا ڈرافٹ محفوظ ہے۔ دوبارہ کوشش کریں۔",
    [HINGLISH]: "Abhi ise sale par nahi daala ja saka. Aapka draft save hai. Phir se try kijiye.",
  },
  marketOptional: {
    [EN]: "Optional: {marketplace} also asks for {facts}. Answer now, or any time later.",
    [HI]: "वैकल्पिक: {marketplace} को {facts} भी चाहिए। अभी जवाब दीजिए, या बाद में कभी भी।",
    [GU]: "વૈકલ્પિક: {marketplace} ને {facts} પણ જોઈએ છે. હમણાં જવાબ આપો, અથવા પછી ક્યારેય.",
    [UR]: "اختیاری: {marketplace} کو {facts} بھی چاہیے۔ ابھی جواب دیں، یا بعد میں کبھی بھی۔",
    [HINGLISH]: "Optional: {marketplace} ko {facts} bhi chahiye. Abhi answer dijiye, ya kabhi bhi baad mein.",
  },
  marketOnSale: {
    [EN]: "It's on sale on Bhendi-Bazaar.Com. To sell it on {marketplaces} too, it needs {n} more answers. It stays on sale here whatever you choose.",
    [HI]: "यह Bhendi-Bazaar.Com पर चालू है। इसे {marketplaces} पर भी बेचने के लिए {n} जवाब और चाहिए। आप जो भी चुनें, यह यहाँ बिक्री पर बना रहेगा।",
    [GU]: "આ Bhendi-Bazaar.Com પર ચાલુ છે. તેને {marketplaces} પર પણ વેચવા માટે {n} જવાબ વધુ જોઈએ. તમે જે પસંદ કરો, તે અહીં વેચાણમાં રહેશે.",
    [UR]: "یہ Bhendi-Bazaar.Com پر چالو ہے۔ اسے {marketplaces} پر بھی بیچنے کے لیے {n} جواب اور چاہییں۔ آپ جو بھی چنیں، یہ یہاں فروخت پر رہے گا۔",
    [HINGLISH]: "Yeh Bhendi-Bazaar.Com par chalu hai. Ise {marketplaces} par bhi bechne ke liye {n} answers chahiye. Yeh yahaan chalu hi rahega.",
  },
  marketSavedDraft: {
    [EN]: "Saved. {marketplace} will be ticked when you put it on sale.",
    [HI]: "सेव हुआ। बिक्री शुरू करते समय {marketplace} पर टिक लग जाएगा।",
    [GU]: "સેવ થયું. વેચાણ ચાલુ કરશો ત્યારે {marketplace} પર ટિક લાગશે.",
    [UR]: "محفوظ ہو گیا۔ فروخت شروع کرتے وقت {marketplace} پر ٹک لگ جائے گا۔",
    [HINGLISH]: "Save ho gaya. Sale par daalte waqt {marketplace} par tick lag jayega.",
  },
  marketSending: {
    [EN]: "Saved. Sending to {marketplace} — any problem shows on this product.",
    [HI]: "सेव हुआ। {marketplace} को भेज रहे हैं — कोई समस्या हो तो इस प्रोडक्ट पर दिखेगी।",
    [GU]: "સેવ થયું. {marketplace} ને મોકલી રહ્યા છીએ — કોઈ સમસ્યા હશે તો આ પ્રોડક્ટ પર દેખાશે.",
    [UR]: "محفوظ ہو گیا۔ {marketplace} کو بھیج رہے ہیں — کوئی مسئلہ ہوا تو اسی پروڈکٹ پر نظر آئے گا۔",
    [HINGLISH]: "Save ho gaya. {marketplace} ko bhej rahe hain — koi problem hui toh is product par dikhegi.",
  },
  marketSendFailed: {
    [EN]: "Saved. {marketplace} couldn't be reached — we'll try again.",
    [HI]: "सेव हुआ। {marketplace} तक नहीं पहुँच पाए — हम फिर कोशिश करेंगे।",
    [GU]: "સેવ થયું. {marketplace} સુધી પહોંચી શક્યા નહીં — અમે ફરી પ્રયત્ન કરીશું.",
    [UR]: "محفوظ ہو گیا۔ {marketplace} تک نہیں پہنچ سکے — ہم دوبارہ کوشش کریں گے۔",
    [HINGLISH]: "Save ho gaya. {marketplace} tak nahi pahunch paaye — hum phir koshish karenge.",
  },
  marketTurnedDown: {
    [EN]: "{marketplace} turned it down: {reason}.",
    [HI]: "{marketplace} ने इसे लौटा दिया: {reason}.",
    [GU]: "{marketplace} એ તેને પાછું મોકલ્યું: {reason}.",
    [UR]: "{marketplace} نے اسے واپس کر دیا: {reason}.",
    [HINGLISH]: "{marketplace} ne ise wapas kar diya: {reason}.",
  },
  numbersLater: {
    [EN]: "Got those numbers. I'll show them for you to check after this question.",
    [HI]: "ये नंबर मिल गए। इस सवाल के बाद मैं इन्हें जाँचने के लिए दिखाऊँगा।",
    [GU]: "આ નંબર મળી ગયા. આ સવાલ પછી હું તમને તપાસવા માટે બતાવીશ.",
    [UR]: "یہ نمبر مل گئے۔ اس سوال کے بعد میں انہیں جانچنے کے لیے دکھاؤں گا۔",
    [HINGLISH]: "Yeh numbers mil gaye. Is question ke baad main inhe check karne ke liye dikhaunga.",
  },
  marketKept: {
    [EN]: "Kept for the marketplaces' card: {fact}: {answer}.",
    [HI]: "मार्केटप्लेस वाले कार्ड के लिए रखा गया: {fact}: {answer}।",
    [GU]: "માર્કેટપ્લેસના કાર્ડ માટે રાખ્યું: {fact}: {answer}.",
    [UR]: "مارکیٹ پلیس والے کارڈ کے لیے رکھ لیا گیا: {fact}: {answer}۔",
    [HINGLISH]: "Marketplaces ke card ke liye rakha gaya: {fact}: {answer}.",
  },
  marketUnread: {
    [EN]: "These save here. We can't check where to send them just now, so nothing goes to a marketplace yet.",
    [HI]: "ये यहाँ सेव होंगे। अभी हम जाँच नहीं पा रहे कि इन्हें कहाँ भेजना है, इसलिए अभी कुछ भी किसी मार्केटप्लेस को नहीं जाएगा।",
    [GU]: "આ અહીં સેવ થશે. હમણાં અમે તપાસી શકતા નથી કે ક્યાં મોકલવું, તેથી હમણાં કશું માર્કેટપ્લેસને જશે નહીં.",
    [UR]: "یہ یہاں محفوظ ہوں گے۔ ابھی ہم جانچ نہیں پا رہے کہ انہیں کہاں بھیجنا ہے، اس لیے ابھی کچھ بھی کسی مارکیٹ پلیس کو نہیں جائے گا۔",
    [HINGLISH]: "Yeh yahaan save honge. Abhi hum check nahi kar paa rahe ki inhe kahaan bhejna hai, isliye abhi kuch bhi marketplace ko nahi jayega.",
  },
  marketReady: {
    [EN]: "Ready for {marketplace} once saved.",
    [HI]: "सेव होते ही {marketplace} के लिए तैयार।",
    [GU]: "સેવ થતાં જ {marketplace} માટે તૈયાર.",
    [UR]: "محفوظ ہوتے ہی {marketplace} کے لیے تیار۔",
    [HINGLISH]: "Save hote hi {marketplace} ke liye ready.",
  },
};

/** The chat's `{token}`s filled in; a token with no value is left as written so a mistake shows. */
export function fill(template: string, params: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole));
}

/** A sentence in the chat's language: every key holds all five (D8), so nothing falls back to English by accident. */
export function sentenceFor(key: SentenceKey, language: ChatLanguage, params?: Record<string, string | number>): string {
  return fill(CHAT_SENTENCES[key][language], params);
}
