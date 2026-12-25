import type { Lang } from '@/lib/types'

/** Every safety- or booking-critical sentence is written here, never by the AI model.
 *  Hindi and Kannada should be reviewed by a native speaker before a clinic goes live. */
type Msg = Record<Lang, string>
const M = {
  greeting: {
    en: 'Hello! I am {name}, the virtual receptionist at {clinic}. I can book, change or cancel appointments and answer questions about fees, timings and doctors. How can I help?',
    hi: 'नमस्ते! मैं {name}, {clinic} की वर्चुअल रिसेप्शनिस्ट हूँ। मैं अपॉइंटमेंट बुक, बदल या रद्द कर सकती हूँ और फीस, समय व डॉक्टरों की जानकारी दे सकती हूँ। मैं आपकी क्या मदद करूँ?',
    kn: 'ನಮಸ್ಕಾರ! ನಾನು {name}, {clinic} ನ ವರ್ಚುವಲ್ ರಿಸೆಪ್ಷನಿಸ್ಟ್. ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಬುಕ್ ಮಾಡಲು, ಬದಲಾಯಿಸಲು ಅಥವಾ ರದ್ದು ಮಾಡಲು, ಹಾಗೂ ಶುಲ್ಕ, ಸಮಯ ಮತ್ತು ವೈದ್ಯರ ಮಾಹಿತಿ ನೀಡಲು ಸಹಾಯ ಮಾಡುತ್ತೇನೆ. ಹೇಗೆ ಸಹಾಯ ಮಾಡಲಿ?',
  },
  demo_notice: {
    en: 'Demonstration only: this clinic, its doctors and its prices are fictional.',
    hi: 'केवल प्रदर्शन के लिए: यह क्लिनिक, इसके डॉक्टर और कीमतें काल्पनिक हैं।',
    kn: 'ಇದು ಕೇವಲ ಪ್ರದರ್ಶನ: ಈ ಕ್ಲಿನಿಕ್, ವೈದ್ಯರು ಮತ್ತು ದರಗಳು ಕಾಲ್ಪನಿಕ.',
  },
  privacy: {
    en: 'Privacy: we use your number, name and appointment details only to manage your appointments. Reply STOP to stop reminders.',
    hi: 'गोपनीयता: आपका नंबर, नाम और अपॉइंटमेंट का विवरण केवल आपके अपॉइंटमेंट के लिए उपयोग होता है। रिमाइंडर बंद करने के लिए STOP लिखें।',
    kn: 'ಗೌಪ್ಯತೆ: ನಿಮ್ಮ ಸಂಖ್ಯೆ, ಹೆಸರು ಮತ್ತು ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ವಿವರಗಳನ್ನು ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಾಗಿ ಮಾತ್ರ ಬಳಸುತ್ತೇವೆ. ಜ್ಞಾಪನೆ ನಿಲ್ಲಿಸಲು STOP ಎಂದು ಕಳುಹಿಸಿ.',
  },
  bot: {
    en: 'I am {name}, an automated assistant for {clinic}. I handle appointments and clinic information. If you would rather speak to a person, just ask.',
    hi: 'मैं {name}, {clinic} की स्वचालित सहायक हूँ। मैं अपॉइंटमेंट और क्लिनिक की जानकारी में मदद करती हूँ। किसी व्यक्ति से बात करनी हो तो बताइए।',
    kn: 'ನಾನು {name}, {clinic} ನ ಸ್ವಯಂಚಾಲಿತ ಸಹಾಯಕಿ. ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಮತ್ತು ಕ್ಲಿನಿಕ್ ಮಾಹಿತಿಗೆ ಸಹಾಯ ಮಾಡುತ್ತೇನೆ. ಸಿಬ್ಬಂದಿಯೊಂದಿಗೆ ಮಾತನಾಡಬೇಕಿದ್ದರೆ ತಿಳಿಸಿ.',
  },
  thanks: { en: 'You are welcome! Message us any time.', hi: 'आपका स्वागत है! कभी भी संदेश भेजें।', kn: 'ಧನ್ಯವಾದಗಳು! ಯಾವಾಗ ಬೇಕಾದರೂ ಸಂದೇಶ ಕಳುಹಿಸಿ.' },
  btn_book: { en: 'Book appointment', hi: 'अपॉइंटमेंट बुक', kn: 'ಬುಕ್ ಮಾಡಿ' },
  btn_my: { en: 'My appointments', hi: 'मेरे अपॉइंटमेंट', kn: 'ನನ್ನ ಬುಕಿಂಗ್' },
  btn_human: { en: 'Talk to staff', hi: 'स्टाफ से बात', kn: 'ಸಿಬ್ಬಂದಿ ಸಂಪರ್ಕ' },
  btn_confirm: { en: 'Confirm', hi: 'पुष्टि करें', kn: 'ಖಚಿತಪಡಿಸಿ' },
  btn_change: { en: 'Change time', hi: 'समय बदलें', kn: 'ಸಮಯ ಬದಲಿಸಿ' },
  btn_decline: { en: 'Do not book', hi: 'बुक न करें', kn: 'ಬೇಡ' },
  btn_keep: { en: 'Keep it', hi: 'रहने दें', kn: 'ಹಾಗೇ ಇರಲಿ' },
  btn_yes_cancel: { en: 'Yes, cancel it', hi: 'हाँ, रद्द करें', kn: 'ಹೌದು, ರದ್ದು ಮಾಡಿ' },
  btn_move: { en: 'Reschedule', hi: 'समय बदलें', kn: 'ಸಮಯ ಬದಲಿಸಿ' },
  btn_cancel: { en: 'Cancel it', hi: 'रद्द करें', kn: 'ರದ್ದು ಮಾಡಿ' },
  choose: { en: 'Choose', hi: 'चुनें', kn: 'ಆಯ್ಕೆ ಮಾಡಿ' },
  more_times: { en: 'More times', hi: 'और समय', kn: 'ಇನ್ನಷ್ಟು ಸಮಯ' },
  other_day: { en: 'Another day', hi: 'कोई और दिन', kn: 'ಬೇರೆ ದಿನ' },
  ask_service: { en: 'Which service would you like?', hi: 'आप कौन सी सेवा लेना चाहेंगे?', kn: 'ನಿಮಗೆ ಯಾವ ಸೇವೆ ಬೇಕು?' },
  ask_date: { en: '{service}: which day suits you? You can also type a date.', hi: '{service}: कौन सा दिन ठीक रहेगा? आप तारीख लिख भी सकते हैं।', kn: '{service}: ಯಾವ ದಿನ ಅನುಕೂಲ? ದಿನಾಂಕವನ್ನು ಟೈಪ್ ಮಾಡಬಹುದು.' },
  slots: { en: 'Available times for {service} on {date}:', hi: '{date} को {service} के लिए उपलब्ध समय:', kn: '{date} ರಂದು {service} ಗೆ ಲಭ್ಯವಿರುವ ಸಮಯ:' },
  slots_multi: { en: 'Available times for {service}:', hi: '{service} के लिए उपलब्ध समय:', kn: '{service} ಗೆ ಲಭ್ಯವಿರುವ ಸಮಯ:' },
  time_taken: { en: '{time} is not available. These are the closest free times for {service} on {date}:', hi: '{time} उपलब्ध नहीं है। {date} को {service} के लिए नज़दीकी खाली समय:', kn: '{time} ಲಭ್ಯವಿಲ್ಲ. {date} ರಂದು {service} ಗೆ ಹತ್ತಿರದ ಖಾಲಿ ಸಮಯ:' },
  none_on: { en: 'There are no free times for {service} on {date}. The next available times are:', hi: '{date} को {service} के लिए कोई समय खाली नहीं है। अगले उपलब्ध समय:', kn: '{date} ರಂದು {service} ಗೆ ಯಾವುದೇ ಸಮಯ ಖಾಲಿ ಇಲ್ಲ. ಮುಂದಿನ ಲಭ್ಯ ಸಮಯ:' },
  none_at_all: { en: 'I could not find a free time for {service} in the next few weeks. Would you like our staff to help?', hi: 'अगले कुछ हफ्तों में {service} के लिए कोई समय खाली नहीं मिला। क्या हमारे स्टाफ आपकी मदद करें?', kn: 'ಮುಂದಿನ ಕೆಲವು ವಾರಗಳಲ್ಲಿ {service} ಗೆ ಸಮಯ ಖಾಲಿ ಇಲ್ಲ. ನಮ್ಮ ಸಿಬ್ಬಂದಿ ಸಹಾಯ ಮಾಡಲೇ?' },
  past_date: { en: 'That date has already passed. Which day would you like?', hi: 'वह तारीख निकल चुकी है। कौन सा दिन चाहिए?', kn: 'ಆ ದಿನಾಂಕ ಕಳೆದಿದೆ. ಯಾವ ದಿನ ಬೇಕು?' },
  ask_name: { en: '{date}, {time} with {doctor}. What is the patient\'s full name?', hi: '{date}, {time}, {doctor}। मरीज़ का पूरा नाम क्या है?', kn: '{date}, {time}, {doctor}. ರೋಗಿಯ ಪೂರ್ಣ ಹೆಸರು ಏನು?' },
  summary_create: {
    en: '*Please check your appointment*\n\nPatient: {name}\nService: {service}\nDoctor: {doctor}\nWhen: {date}, {time}\nFee: {fee}\n\nShall I book it? By confirming, you agree to the clinic storing these details for your appointment. To book for someone else, reply with their name.',
    hi: '*कृपया अपॉइंटमेंट जाँच लें*\n\nमरीज़: {name}\nसेवा: {service}\nडॉक्टर: {doctor}\nसमय: {date}, {time}\nफीस: {fee}\n\nक्या मैं बुक कर दूँ? पुष्टि करने पर आप सहमत हैं कि क्लिनिक यह विवरण आपके अपॉइंटमेंट के लिए रखे। किसी और के लिए बुक करना हो तो उनका नाम भेजें।',
    kn: '*ದಯವಿಟ್ಟು ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಪರಿಶೀಲಿಸಿ*\n\nರೋಗಿ: {name}\nಸೇವೆ: {service}\nವೈದ್ಯರು: {doctor}\nಸಮಯ: {date}, {time}\nಶುಲ್ಕ: {fee}\n\nಬುಕ್ ಮಾಡಲೇ? ಖಚಿತಪಡಿಸಿದರೆ, ಈ ವಿವರಗಳನ್ನು ಕ್ಲಿನಿಕ್ ಇಟ್ಟುಕೊಳ್ಳಲು ನೀವು ಒಪ್ಪುತ್ತೀರಿ. ಬೇರೆಯವರಿಗಾಗಿ ಬುಕ್ ಮಾಡಲು ಅವರ ಹೆಸರು ಕಳುಹಿಸಿ.',
  },
  summary_reschedule: {
    en: '*Please check the new time*\n\nBooking: {ref}\nService: {service}\nDoctor: {doctor}\nOld time: {old}\nNew time: {date}, {time}\n\nShall I make this change?',
    hi: '*कृपया नया समय जाँच लें*\n\nबुकिंग: {ref}\nसेवा: {service}\nडॉक्टर: {doctor}\nपुराना समय: {old}\nनया समय: {date}, {time}\n\nक्या मैं यह बदलाव कर दूँ?',
    kn: '*ದಯವಿಟ್ಟು ಹೊಸ ಸಮಯ ಪರಿಶೀಲಿಸಿ*\n\nಬುಕಿಂಗ್: {ref}\nಸೇವೆ: {service}\nವೈದ್ಯರು: {doctor}\nಹಳೆಯ ಸಮಯ: {old}\nಹೊಸ ಸಮಯ: {date}, {time}\n\nಈ ಬದಲಾವಣೆ ಮಾಡಲೇ?',
  },
  summary_cancel: {
    en: '*Cancel this appointment?*\n\nBooking: {ref}\nService: {service}\nDoctor: {doctor}\nWhen: {date}, {time}\n\nPolicy: {policy}',
    hi: '*क्या यह अपॉइंटमेंट रद्द करना है?*\n\nबुकिंग: {ref}\nसेवा: {service}\nडॉक्टर: {doctor}\nसमय: {date}, {time}\n\nनीति: {policy}',
    kn: '*ಈ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ರದ್ದು ಮಾಡಬೇಕೇ?*\n\nಬುಕಿಂಗ್: {ref}\nಸೇವೆ: {service}\nವೈದ್ಯರು: {doctor}\nಸಮಯ: {date}, {time}\n\nನಿಯಮ: {policy}',
  },
  cancel_policy: {
    en: 'free cancellation up to {cutoff} before the start time.', hi: 'शुरू होने से {cutoff} पहले तक निःशुल्क रद्द कर सकते हैं।', kn: 'ಪ್ರಾರಂಭಕ್ಕೆ {cutoff} ಮೊದಲು ಉಚಿತವಾಗಿ ರದ್ದು ಮಾಡಬಹುದು.',
  },
  done_create: {
    en: '✅ *Appointment confirmed*\n\nReference: *{ref}*\nPatient: {name}\nService: {service}\nDoctor: {doctor}\nWhen: {date}, {time}\nWhere: {address}\n\n{prep}',
    hi: '✅ *अपॉइंटमेंट पक्का हो गया*\n\nरेफरेंस: *{ref}*\nमरीज़: {name}\nसेवा: {service}\nडॉक्टर: {doctor}\nसमय: {date}, {time}\nपता: {address}\n\n{prep}',
    kn: '✅ *ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಖಚಿತವಾಗಿದೆ*\n\nಉಲ್ಲೇಖ: *{ref}*\nರೋಗಿ: {name}\nಸೇವೆ: {service}\nವೈದ್ಯರು: {doctor}\nಸಮಯ: {date}, {time}\nಸ್ಥಳ: {address}\n\n{prep}',
  },
  done_reschedule: {
    en: '✅ *Appointment moved*\n\nReference: *{ref}*\nService: {service}\nDoctor: {doctor}\nNew time: {date}, {time}\n\nYour reminders have been updated.',
    hi: '✅ *अपॉइंटमेंट का समय बदल गया*\n\nरेफरेंस: *{ref}*\nसेवा: {service}\nडॉक्टर: {doctor}\nनया समय: {date}, {time}\n\nआपके रिमाइंडर भी बदल दिए गए हैं।',
    kn: '✅ *ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಸಮಯ ಬದಲಾಗಿದೆ*\n\nಉಲ್ಲೇಖ: *{ref}*\nಸೇವೆ: {service}\nವೈದ್ಯರು: {doctor}\nಹೊಸ ಸಮಯ: {date}, {time}\n\nನಿಮ್ಮ ಜ್ಞಾಪನೆಗಳನ್ನೂ ನವೀಕರಿಸಲಾಗಿದೆ.',
  },
  done_cancel: {
    en: 'Your appointment {ref} on {date}, {time} has been cancelled. You can book again any time.',
    hi: '{date}, {time} का आपका अपॉइंटमेंट {ref} रद्द कर दिया गया है। आप कभी भी फिर से बुक कर सकते हैं।',
    kn: '{date}, {time} ರ ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ {ref} ರದ್ದಾಗಿದೆ. ಯಾವಾಗ ಬೇಕಾದರೂ ಮತ್ತೆ ಬುಕ್ ಮಾಡಬಹುದು.',
  },
  declined: { en: 'No problem, nothing has been changed. Is there anything else I can help with?', hi: 'कोई बात नहीं, कुछ भी बदला नहीं गया है। और कोई मदद चाहिए?', kn: 'ಪರವಾಗಿಲ್ಲ, ಏನನ್ನೂ ಬದಲಾಯಿಸಿಲ್ಲ. ಬೇರೆ ಏನಾದರೂ ಸಹಾಯ ಬೇಕೇ?' },
  expired: { en: 'That request has expired, so nothing was changed. Shall we choose a time again?', hi: 'वह अनुरोध पुराना हो गया है, इसलिए कुछ नहीं बदला गया। क्या फिर से समय चुनें?', kn: 'ಆ ವಿನಂತಿಯ ಅವಧಿ ಮುಗಿದಿದೆ, ಏನೂ ಬದಲಾಗಿಲ್ಲ. ಮತ್ತೆ ಸಮಯ ಆಯ್ಕೆ ಮಾಡೋಣವೇ?' },
  just_taken: { en: 'Sorry, that time has just been taken, so it was not booked.', hi: 'क्षमा करें, वह समय अभी-अभी किसी और ने ले लिया, इसलिए बुक नहीं हुआ।', kn: 'ಕ್ಷಮಿಸಿ, ಆ ಸಮಯ ಈಗಷ್ಟೇ ಬುಕ್ ಆಗಿದೆ, ಆದ್ದರಿಂದ ನಿಮ್ಮ ಬುಕಿಂಗ್ ಆಗಿಲ್ಲ.' },
  too_many: { en: 'This number already has the maximum number of upcoming appointments, so I cannot add another. Our staff can help you.', hi: 'इस नंबर पर पहले से अधिकतम अपॉइंटमेंट हैं, इसलिए मैं और नहीं जोड़ सकती। हमारे स्टाफ आपकी मदद कर सकते हैं।', kn: 'ಈ ಸಂಖ್ಯೆಯಲ್ಲಿ ಈಗಾಗಲೇ ಗರಿಷ್ಠ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳಿವೆ. ನಮ್ಮ ಸಿಬ್ಬಂದಿ ಸಹಾಯ ಮಾಡುತ್ತಾರೆ.' },
  cutoff: { en: 'This appointment is too close for me to change here. Our staff can help you with it.', hi: 'यह अपॉइंटमेंट बहुत नज़दीक है, इसलिए मैं इसे यहाँ नहीं बदल सकती। हमारे स्टाफ मदद करेंगे।', kn: 'ಈ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಸಮಯ ತುಂಬಾ ಹತ್ತಿರವಿದೆ, ಇಲ್ಲಿ ಬದಲಾಯಿಸಲು ಆಗುವುದಿಲ್ಲ. ನಮ್ಮ ಸಿಬ್ಬಂದಿ ಸಹಾಯ ಮಾಡುತ್ತಾರೆ.' },
  booking_error: { en: 'Something went wrong and nothing was booked or changed. I have asked our staff to help you.', hi: 'कुछ गड़बड़ हुई और कुछ भी बुक या बदला नहीं गया। मैंने स्टाफ को आपकी मदद के लिए बताया है।', kn: 'ಏನೋ ತೊಂದರೆಯಾಗಿದೆ, ಏನೂ ಬುಕ್ ಅಥವಾ ಬದಲಾವಣೆ ಆಗಿಲ್ಲ. ನಮ್ಮ ಸಿಬ್ಬಂದಿಗೆ ತಿಳಿಸಿದ್ದೇನೆ.' },
  no_appointments: { en: 'I could not find an upcoming appointment for this number. Would you like to book one?', hi: 'इस नंबर पर कोई आने वाला अपॉइंटमेंट नहीं मिला। क्या बुक करना चाहेंगे?', kn: 'ಈ ಸಂಖ್ಯೆಗೆ ಯಾವುದೇ ಮುಂಬರುವ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಇಲ್ಲ. ಬುಕ್ ಮಾಡಬೇಕೇ?' },
  not_found: { en: 'I could not find that booking for this number.', hi: 'इस नंबर पर वह बुकिंग नहीं मिली।', kn: 'ಈ ಸಂಖ್ಯೆಗೆ ಆ ಬುಕಿಂಗ್ ಸಿಗಲಿಲ್ಲ.' },
  your_appointments: { en: 'Your upcoming appointments:', hi: 'आपके आने वाले अपॉइंटमेंट:', kn: 'ನಿಮ್ಮ ಮುಂಬರುವ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು:' },
  which_cancel: { en: 'Which appointment would you like to cancel?', hi: 'कौन सा अपॉइंटमेंट रद्द करना है?', kn: 'ಯಾವ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ರದ್ದು ಮಾಡಬೇಕು?' },
  which_move: { en: 'Which appointment would you like to move?', hi: 'किस अपॉइंटमेंट का समय बदलना है?', kn: 'ಯಾವ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಸಮಯ ಬದಲಿಸಬೇಕು?' },
  cutoff_next: {
    en: 'I have told them, and they will reply here. For a quick answer, call {phone}. I can still help you with anything else.',
    hi: 'मैंने उन्हें बता दिया है, वे यहीं उत्तर देंगे। जल्दी हो तो {phone} पर कॉल करें। बाकी किसी भी चीज़ में मैं मदद कर सकती हूँ।',
    kn: 'ನಾನು ಅವರಿಗೆ ತಿಳಿಸಿದ್ದೇನೆ, ಅವರು ಇಲ್ಲೇ ಉತ್ತರಿಸುತ್ತಾರೆ. ತುರ್ತಾಗಿದ್ದರೆ {phone} ಗೆ ಕರೆ ಮಾಡಿ. ಬೇರೆ ಯಾವುದೇ ವಿಷಯಕ್ಕೆ ನಾನು ಸಹಾಯ ಮಾಡುತ್ತೇನೆ.',
  },
  waiting: {
    en: 'Our team has your request and will reply here. If you would rather not wait, I can carry on helping you.',
    hi: 'आपका अनुरोध हमारी टीम के पास है, वे यहीं उत्तर देंगे। इंतज़ार न करना हो तो मैं आपकी मदद जारी रख सकती हूँ।',
    kn: 'ನಿಮ್ಮ ವಿನಂತಿ ನಮ್ಮ ತಂಡದ ಬಳಿ ಇದೆ, ಅವರು ಇಲ್ಲೇ ಉತ್ತರಿಸುತ್ತಾರೆ. ಕಾಯಲು ಇಷ್ಟವಿಲ್ಲದಿದ್ದರೆ ನಾನು ಸಹಾಯ ಮುಂದುವರಿಸುತ್ತೇನೆ.',
  },
  waiting_emergency: { en: 'If this is an emergency, call {number} or 108 now.', hi: 'आपातकाल हो तो अभी {number} या 108 पर कॉल करें।', kn: 'ತುರ್ತು ಪರಿಸ್ಥಿತಿ ಇದ್ದರೆ ಈಗಲೇ {number} ಅಥವಾ 108 ಗೆ ಕರೆ ಮಾಡಿ.' },
  btn_resume: { en: 'Continue here', hi: 'यहीं जारी रखें', kn: 'ಇಲ್ಲೇ ಮುಂದುವರಿಸಿ' },
  resumed: { en: 'I am back. What would you like to do?', hi: 'मैं वापस आ गई हूँ। आप क्या करना चाहेंगे?', kn: 'ನಾನು ಮತ್ತೆ ಸಹಾಯಕ್ಕೆ ಇದ್ದೇನೆ. ಏನು ಮಾಡಬೇಕು?' },
  human: { en: 'I have asked our reception team to take over. They will reply here as soon as they can.', hi: 'मैंने हमारी रिसेप्शन टीम को सूचित कर दिया है। वे जल्द से जल्द यहीं उत्तर देंगे।', kn: 'ನಮ್ಮ ರಿಸೆಪ್ಷನ್ ತಂಡಕ್ಕೆ ತಿಳಿಸಿದ್ದೇನೆ. ಅವರು ಆದಷ್ಟು ಬೇಗ ಇಲ್ಲೇ ಉತ್ತರಿಸುತ್ತಾರೆ.' },
  complaint: { en: 'I am sorry about your experience. I have passed this to our team, and a person will reply here.', hi: 'आपको हुई परेशानी के लिए खेद है। मैंने यह हमारी टीम को भेज दिया है, और वे यहीं उत्तर देंगे।', kn: 'ನಿಮಗಾದ ತೊಂದರೆಗೆ ಕ್ಷಮಿಸಿ. ಇದನ್ನು ನಮ್ಮ ತಂಡಕ್ಕೆ ತಿಳಿಸಿದ್ದೇನೆ, ಅವರು ಇಲ್ಲೇ ಉತ್ತರಿಸುತ್ತಾರೆ.' },
  data_request: { en: 'I have passed your data request to our team. They will reply here to complete it.', hi: 'मैंने आपके डेटा का अनुरोध टीम को भेज दिया है। वे यहीं उत्तर देंगे।', kn: 'ನಿಮ್ಮ ಮಾಹಿತಿ ಕುರಿತ ವಿನಂತಿಯನ್ನು ತಂಡಕ್ಕೆ ಕಳುಹಿಸಿದ್ದೇನೆ. ಅವರು ಇಲ್ಲೇ ಉತ್ತರಿಸುತ್ತಾರೆ.' },
  medical: { en: 'I am an administrative assistant, so I cannot give medical advice or suggest medicines. A doctor can help you with this. Would you like me to book a consultation?', hi: 'मैं केवल प्रशासनिक सहायक हूँ, इसलिए चिकित्सा सलाह या दवा नहीं बता सकती। डॉक्टर इसमें आपकी मदद कर सकते हैं। क्या मैं परामर्श बुक कर दूँ?', kn: 'ನಾನು ಆಡಳಿತ ಸಹಾಯಕಿ ಮಾತ್ರ, ವೈದ್ಯಕೀಯ ಸಲಹೆ ಅಥವಾ ಔಷಧಿ ಸೂಚಿಸಲು ಆಗುವುದಿಲ್ಲ. ವೈದ್ಯರು ನಿಮಗೆ ಸಹಾಯ ಮಾಡುತ್ತಾರೆ. ಸಮಾಲೋಚನೆ ಬುಕ್ ಮಾಡಲೇ?' },
  emergency: { en: '🚨 This may be an emergency. Please call *{number}* (or 108 for an ambulance) now, or go to the nearest hospital emergency department. Do not wait for a reply here. I have also alerted our staff.', hi: '🚨 यह आपातकाल हो सकता है। कृपया अभी *{number}* (या एम्बुलेंस के लिए 108) पर कॉल करें, या नज़दीकी अस्पताल के इमरजेंसी विभाग जाएँ। यहाँ उत्तर की प्रतीक्षा न करें। मैंने स्टाफ को भी सूचित किया है।', kn: '🚨 ಇದು ತುರ್ತು ಪರಿಸ್ಥಿತಿ ಇರಬಹುದು. ದಯವಿಟ್ಟು ಈಗಲೇ *{number}* (ಅಥವಾ ಆಂಬ್ಯುಲೆನ್ಸ್‌ಗೆ 108) ಗೆ ಕರೆ ಮಾಡಿ, ಅಥವಾ ಹತ್ತಿರದ ಆಸ್ಪತ್ರೆಯ ತುರ್ತು ವಿಭಾಗಕ್ಕೆ ಹೋಗಿ. ಇಲ್ಲಿ ಉತ್ತರಕ್ಕಾಗಿ ಕಾಯಬೇಡಿ. ನಮ್ಮ ಸಿಬ್ಬಂದಿಗೂ ತಿಳಿಸಿದ್ದೇನೆ.' },
  self_harm: { en: 'I am really sorry you are going through this. You do not have to face it alone. Please call Tele-MANAS on *14416* (free, 24 hours), or *{number}* if you are in immediate danger. If you can, stay with someone you trust. I have also alerted our staff.', hi: 'मुझे बहुत दुख है कि आप इससे गुज़र रहे हैं। आप अकेले नहीं हैं। कृपया टेली-मानस *14416* (निःशुल्क, 24 घंटे) पर कॉल करें, और तुरंत खतरा हो तो *{number}* पर। हो सके तो किसी भरोसेमंद व्यक्ति के साथ रहें। मैंने स्टाफ को भी सूचित किया है।', kn: 'ನೀವು ಇದನ್ನು ಅನುಭವಿಸುತ್ತಿರುವುದು ತುಂಬಾ ಬೇಸರದ ಸಂಗತಿ. ನೀವು ಒಬ್ಬಂಟಿಯಲ್ಲ. ದಯವಿಟ್ಟು ಟೆಲಿ-ಮಾನಸ್ *14416* (ಉಚಿತ, 24 ಗಂಟೆ) ಗೆ ಕರೆ ಮಾಡಿ, ತಕ್ಷಣದ ಅಪಾಯವಿದ್ದರೆ *{number}* ಗೆ ಕರೆ ಮಾಡಿ. ಸಾಧ್ಯವಾದರೆ ನಂಬಿಕಸ್ಥರ ಜೊತೆ ಇರಿ. ನಮ್ಮ ಸಿಬ್ಬಂದಿಗೂ ತಿಳಿಸಿದ್ದೇನೆ.' },
  unknown: { en: 'I do not have verified information about that. I have flagged it for our staff. Meanwhile, I can help with appointments, fees, timings or doctors.', hi: 'इसके बारे में मेरे पास पक्की जानकारी नहीं है। मैंने स्टाफ को बता दिया है। तब तक मैं अपॉइंटमेंट, फीस, समय या डॉक्टरों के बारे में मदद कर सकती हूँ।', kn: 'ಇದರ ಬಗ್ಗೆ ನನ್ನ ಬಳಿ ಖಚಿತ ಮಾಹಿತಿ ಇಲ್ಲ. ಸಿಬ್ಬಂದಿಗೆ ತಿಳಿಸಿದ್ದೇನೆ. ಅಷ್ಟರಲ್ಲಿ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್, ಶುಲ್ಕ, ಸಮಯ ಅಥವಾ ವೈದ್ಯರ ಬಗ್ಗೆ ಸಹಾಯ ಮಾಡಬಲ್ಲೆ.' },
  unsupported: { en: 'I can only read text messages at the moment. Please type your question.', hi: 'अभी मैं केवल टेक्स्ट संदेश पढ़ सकती हूँ। कृपया अपना सवाल लिखें।', kn: 'ಸದ್ಯಕ್ಕೆ ನಾನು ಪಠ್ಯ ಸಂದೇಶಗಳನ್ನು ಮಾತ್ರ ಓದಬಲ್ಲೆ. ದಯವಿಟ್ಟು ಟೈಪ್ ಮಾಡಿ.' },
  slow_down: { en: 'You are sending messages very quickly. Please wait a minute and try again.', hi: 'आप बहुत तेज़ी से संदेश भेज रहे हैं। कृपया एक मिनट रुककर फिर कोशिश करें।', kn: 'ತುಂಬಾ ವೇಗವಾಗಿ ಸಂದೇಶಗಳು ಬರುತ್ತಿವೆ. ಒಂದು ನಿಮಿಷ ಕಾದು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.' },
  stopped: { en: 'You will no longer receive reminders or notifications from us. You can still message us here. Reply START to turn them back on.', hi: 'अब आपको हमारी ओर से रिमाइंडर या सूचनाएँ नहीं मिलेंगी। आप यहाँ संदेश भेज सकते हैं। फिर से शुरू करने के लिए START लिखें।', kn: 'ಇನ್ನು ಮುಂದೆ ನಿಮಗೆ ಜ್ಞಾಪನೆಗಳು ಬರುವುದಿಲ್ಲ. ನೀವು ಇಲ್ಲಿ ಸಂದೇಶ ಕಳುಹಿಸಬಹುದು. ಮತ್ತೆ ಪ್ರಾರಂಭಿಸಲು START ಎಂದು ಕಳುಹಿಸಿ.' },
  started: { en: 'Reminders are back on.', hi: 'रिमाइंडर फिर से चालू हैं।', kn: 'ಜ್ಞಾಪನೆಗಳು ಮತ್ತೆ ಪ್ರಾರಂಭವಾಗಿವೆ.' },
  lang_set: { en: 'Sure, I will reply in English. How can I help?', hi: 'ठीक है, मैं हिंदी में उत्तर दूँगी। मैं क्या मदद करूँ?', kn: 'ಸರಿ, ನಾನು ಕನ್ನಡದಲ್ಲಿ ಉತ್ತರಿಸುತ್ತೇನೆ. ಹೇಗೆ ಸಹಾಯ ಮಾಡಲಿ?' },
  hours: { en: 'Our working hours:\n{hours}', hi: 'हमारे काम के घंटे:\n{hours}', kn: 'ನಮ್ಮ ಕೆಲಸದ ಸಮಯ:\n{hours}' },
  closed: { en: 'Closed', hi: 'बंद', kn: 'ಮುಚ್ಚಿದೆ' },
  closures: { en: 'Upcoming closures:', hi: 'आगामी छुट्टियाँ:', kn: 'ಮುಂಬರುವ ರಜೆಗಳು:' },
  location: { en: 'We are at {address}.\nMap: {map}', hi: 'हमारा पता: {address}\nनक्शा: {map}', kn: 'ನಮ್ಮ ವಿಳಾಸ: {address}\nನಕ್ಷೆ: {map}' },
  contact: { en: 'You can reach us on {phone} or {email}.', hi: 'आप हमसे {phone} या {email} पर संपर्क कर सकते हैं।', kn: 'ನಮ್ಮನ್ನು {phone} ಅಥವಾ {email} ನಲ್ಲಿ ಸಂಪರ್ಕಿಸಿ.' },
  payment: { en: 'We accept: {methods}.', hi: 'हम स्वीकार करते हैं: {methods}।', kn: 'ನಾವು ಸ್ವೀಕರಿಸುತ್ತೇವೆ: {methods}.' },
  fee_one: { en: '{service}: *{fee}* ({mins} minutes). {note}\nWould you like to book?', hi: '{service}: *{fee}* ({mins} मिनट)। {note}\nक्या आप बुक करना चाहेंगे?', kn: '{service}: *{fee}* ({mins} ನಿಮಿಷ). {note}\nಬುಕ್ ಮಾಡಬೇಕೇ?' },
  fee_list: { en: 'Our services and fees:', hi: 'हमारी सेवाएँ और फीस:', kn: 'ನಮ್ಮ ಸೇವೆಗಳು ಮತ್ತು ಶುಲ್ಕ:' },
  fee_unknown: { en: 'please ask at reception', hi: 'कृपया रिसेप्शन पर पूछें', kn: 'ರಿಸೆಪ್ಷನ್‌ನಲ್ಲಿ ಕೇಳಿ' },
  doctors: { en: 'Our doctors:', hi: 'हमारे डॉक्टर:', kn: 'ನಮ್ಮ ವೈದ್ಯರು:' },
} satisfies Record<string, Msg>

export type MsgKey = keyof typeof M

export function t(key: MsgKey, lang: Lang, vars: Record<string, string | number | null | undefined> = {}): string {
  return (M[key] as Msg)[lang].replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? '')).replace(/[ \t]+\n/g, '\n').trim()
}

export function duration(mins: number, lang: Lang): string {
  const h = mins % 60 === 0
  const n = h ? mins / 60 : mins
  if (lang === 'hi') return h ? `${n} घंटे` : `${n} मिनट`
  if (lang === 'kn') return h ? `${n} ಗಂಟೆ` : `${n} ನಿಮಿಷ`
  return h ? `${n} hour${n === 1 ? '' : 's'}` : `${n} minutes`
}
