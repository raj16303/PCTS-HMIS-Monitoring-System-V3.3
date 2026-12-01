# PCTS & HMIS Monitoring System — Google Apps Script & Google Sheet Setup Guide
**चिकित्सा एवं स्वास्थ्य विभाग — कार्यालय ब्लॉक मुख्य चिकित्सा एवं स्वास्थ्य अधिकारी, बनेड़ा (भीलवाड़ा)**  
**Developed By: RS Solanki, IA**

---

## 📦 इस पैकेज (ZIP) में क्या-क्या शामिल है:
1. `Code.gs` — Google Apps Script का मुख्य बैकएंड सर्वर कोड (doGet Web App, doPost, Sheet Reading, Auto-formatting)
2. `index.html` — संपूर्ण मॉनिटरिंग सिस्टम का फ्रंटएंड वेब ऐप (Executive Dashboard, 8 Compile Reports, PDF Exporter, Direct Sheet Sync)
3. `appsscript.json` — Apps Script का मैनिफेस्ट (Manifest) कॉन्फ़िगरेशन
4. `Sample_HMIS_Data.csv` — बनेड़ा ब्लॉक का रेडी-टू-इम्पोर्ट सैंपल HMIS डेटा
5. `README_SETUP_GUIDE.md` — यह सम्पूर्ण इंस्टॉलेशन व डिप्लॉयमेंट गाइड

---

## 🚀 100% वर्किंग Google Web App + Google Sheet सेटअप (स्टेप-बाय-स्टेप)

### स्टेप 1: नई Google Sheet बनाएं
1. अपने ब्राउज़र में जाएं और [https://sheet.new](https://sheet.new) खोलें (या Google Drive में New > Google Sheets बनाएं)।
2. शीट का नाम रखें: `HMIS & PCTS Monitoring - Banera`
3. पहली शीट टैब का नाम `HMIS_Data` रखें (या डिफ़ॉल्ट `Sheet1` भी काम करेगा)।
4. यदि आप सैंपल डेटा इम्पोर्ट करना चाहते हैं:
   - Google Sheet में **File > Import > Upload** पर जाएं।
   - इस ज़िप में दी गई `Sample_HMIS_Data.csv` फ़ाइल को अपलोड करें।
   - Import location: "Replace current sheet" चुनें।

---

### स्टेप 2: Apps Script एडिटर खोलें
1. Google Sheet के टॉप मेन्यू बार में जाएं:  
   👉 **Extensions** > **Apps Script** पर क्लिक करें।
2. एक नया Apps Script एडिटर टैब खुल जाएगा।
3. ऊपर बाईं ओर प्रोजेक्ट का नाम `HMIS Monitoring Web App` रख दें।

---

### स्टेप 3: कोड फाइल्स जोड़ें

#### फ़ाइल 1: `Code.gs`
1. एडिटर में पहले से मौजूद `Code.gs` के अंदर का सारा कोड हटा दें (Select All & Delete)।
2. इस ज़िप पैकेज की **`Code.gs`** फ़ाइल को खोलें और उसका पूरा कोड कॉपी करके Apps Script के `Code.gs` में पेस्ट कर दें।
3. **Save** (Ctrl + S या फ़्लॉपी आइकन) पर क्लिक करें।

#### फ़ाइल 2: `index.html`
1. बाईं ओर Files के पास **`+` (Add a file)** आइकन पर क्लिक करें।
2. **HTML** चुनें।
3. फ़ाइल का नाम ठीक **`index`** टाइप करें और Enter दबाएं (यह `index.html` बन जाएगी)।
4. इस ज़िप पैकेज की **`index.html`** फ़ाइल को खोलें (किसी भी टेक्स्ट एडिटर जैसे Notepad या VS Code में), पूरा कोड कॉपी करें और Apps Script के `index.html` में पेस्ट कर दें।
5. **Save** (Ctrl + S) दबाएं।

#### फ़ाइल 3: `appsscript.json` (वैकल्पिक / यदि सेटिंग्स दिखानी हों)
1. बाईं ओर गियर आइकन (Project Settings) पर क्लिक करें।
2. "Show 'appsscript.json' manifest file in editor" पर टिक करें।
3. Files मेन्यू में `appsscript.json` दिखाई देगा, उसमें दिया गया टाइमज़ोन `Asia/Kolkata` सत्यापित करें।

---

### स्टेप 4: Web App को डिप्लॉय (Deploy) करें
1. Apps Script एडिटर के ऊपर दाईं ओर नीले रंग के बटन **Deploy** पर क्लिक करें।
2. **New deployment** चुनें।
3. बाईं ओर "Select type" (गियर आइकन) पर क्लिक करके **Web app** चुनें।
4. निम्नलिखित सेटिंग्स भरें:
   - **Description**: `Version 1.1.0 Production`
   - **Execute as**: `Me (your-email@gmail.com)` *(बहुत महत्वपूर्ण: इसे 'Me' ही रखें)*
   - **Who has access**: `Anyone` *(ताकि कोई भी अधिकृत यूज़र पासवर्ड डालकर लॉगिन कर सके)*
5. नीचे **Deploy** बटन पर क्लिक करें।

---

### स्टेप 5: Authorize Access (अनुमति दें)
पहली बार डिप्लॉय करने पर Google आपसे परमिशन मांगेगा:
1. **Authorize access** बटन पर क्लिक करें।
2. अपना Google Account चुनें।
3. यदि "Google hasn't verified this app" (चेतावनी) स्क्रीन आए:
   - नीचे छोटे अक्षरों में **Advanced** पर क्लिक करें।
   - फिर **Go to HMIS Monitoring Web App (unsafe)** पर क्लिक करें।
4. अगली स्क्रीन पर **Allow** पर क्लिक करें।

---

### स्टेप 6: आपका Web App तैयार है! 🎉
डिप्लॉयमेंट पूरा होने पर आपको **Web app URL** प्राप्त होगा, जैसे:
`https://script.google.com/macros/s/AKfycbx.../exec`

1. इस URL को कॉपी करें और नए टैब में खोलें!
2. लॉगिन स्क्रीन दिखाई देगी:
   - **User ID**: `Raj` (पासवर्ड: `Raj#333`) — Admin Access
   - **User ID**: `bhilwara` (पासवर्ड: `Hmis@2026`) — Regular Access
3. लॉगिन होते ही यह सीधे आपकी Google Sheet से डेटा लोड कर लेगा!
4. Google Sheet मेन्यू बार में आपको **🏥 HMIS Monitoring** मेन्यू भी मिलेगा, जहाँ से आप 1-क्लिक में वेब ऐप लिंक खोल सकते हैं या डेटा आँकड़े देख सकते हैं।

---

## 💡 मुख्य विशेषताएँ (Key Highlights)
- **Zero Server Cost**: 100% Google Cloud / Google Drive इन्फ्रास्ट्रक्चर पर चलता है।
- **Real-Time Data**: Google Sheet में कोई भी नया महीना या डेटा अपडेट करें, वेब ऐप में तुरंत "Fetch Google Sheet Data" दबाते ही नया डेटा रिफ्लेक्ट हो जाता है।
- **Excel & CSV Import**: सीधे अपनी कंप्यूटर फाइल्स को भी ड्रैग एंड ड्रॉप करके देखा जा सकता है।
- **High-Definition Print & Landscape PDF**: 12 के 12 महीनों की रिपोर्ट A4 Landscape में 1st पेज पर ही बिना कटे डाउनलोड होती है।
- **Bulk Facility Export**: पूरे ब्लॉक की सभी सुविधाओं के लिए 1-क्लिक ज़िप एक्सपोर्ट।

---
**Medical & Health Department — BCMHO Banera (Bhilwara)**
