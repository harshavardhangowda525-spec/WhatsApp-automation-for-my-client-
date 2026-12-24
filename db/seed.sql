-- Infinity Demo Clinic. EVERYTHING HERE IS FICTIONAL: no real doctors, patients, prices or address.
-- Safe to re-run: it does nothing if the demo clinic already exists.
do $$
declare
  c constant uuid := '00000000-0000-4000-8000-000000000001';
  d1 constant uuid := '00000000-0000-4000-8000-0000000000d1';
  d2 constant uuid := '00000000-0000-4000-8000-0000000000d2';
  d3 constant uuid := '00000000-0000-4000-8000-0000000000d3';
  s1 constant uuid := '00000000-0000-4000-8000-0000000000a1';
  s2 constant uuid := '00000000-0000-4000-8000-0000000000a2';
  s3 constant uuid := '00000000-0000-4000-8000-0000000000a3';
  s4 constant uuid := '00000000-0000-4000-8000-0000000000a4';
  s5 constant uuid := '00000000-0000-4000-8000-0000000000a5';
  s6 constant uuid := '00000000-0000-4000-8000-0000000000a6';
  names text[] := array['Test Patient Arjun','Test Patient Meera','Test Patient Kiran','Test Patient Divya','Test Patient Rahul','Test Patient Sneha','Test Patient Vikram','Test Patient Lakshmi'];
  w int; i int; pid uuid; svc uuid; slot record; r jsonb; base date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if exists (select 1 from public.clinics where id = c) then return; end if;

  insert into public.clinics (id, slug, name, description, address, maps_url, phone, email, booking_prefix, payment_methods,
    appointment_policy, cancellation_policy, pre_appointment_instructions, privacy_notice, is_demo)
  values (c, 'infinity-demo-clinic', 'Infinity Demo Clinic',
    'A fictional multi-speciality clinic used to demonstrate the AI receptionist. General medicine, dental and skin care.',
    '100 Sample Road, Demo Layout, Bengaluru 560000 (fictional address)', 'https://www.google.com/maps/search/?api=1&query=Bengaluru',
    '+91 00000 00000', 'demo@example.com', 'IDC', '{Cash,UPI,Debit card,Credit card}',
    'Please arrive 10 minutes before your appointment. Each slot is held for 15 minutes past the start time.',
    'Appointments can be cancelled or rescheduled free of charge up to 2 hours before the start time. After that, please speak to our reception team.',
    'Please bring any previous prescriptions and reports, and a photo ID.',
    'We use your WhatsApp number, name and appointment details only to manage your appointments. Reply STOP to stop reminders, or ask us to delete your data at any time.',
    true);
  insert into public.ai_settings (clinic_id) values (c);
  insert into public.integration_settings (clinic_id, provider) values (c, 'whatsapp'), (c, 'google_calendar');

  for w in 1..6 loop
    insert into public.clinic_hours (clinic_id, weekday, opens, closes) values (c, w, '09:00', case when w = 6 then '14:00'::time else '20:00' end);
  end loop;

  insert into public.doctors (id, clinic_id, name, qualifications, specialization, bio, languages, aliases) values
    (d1, c, 'Dr. Ananya Rao', 'MBBS, MD (General Medicine), fictional', 'General Physician', 'Fictional doctor profile for demonstration.', '{English,Kannada,Hindi}', '{ananya,rao,ಅನನ್ಯ,ರಾವ್,अनन्या,राव}'),
    (d2, c, 'Dr. Rohan Mehta', 'BDS, MDS (Orthodontics), fictional', 'Dentist', 'Fictional doctor profile for demonstration.', '{English,Hindi}', '{rohan,mehta,ರೋಹನ್,ಮೆಹ್ತಾ,रोहन,मेहता}'),
    (d3, c, 'Dr. Kavya Shetty', 'MBBS, MD (Dermatology), fictional', 'Dermatologist', 'Fictional doctor profile for demonstration.', '{English,Kannada}', '{kavya,shetty,ಕಾವ್ಯ,ಶೆಟ್ಟಿ,काव्या,शेट्टी}');

  insert into public.services (id, clinic_id, name, category, description, fee_inr, fee_note, duration_minutes, buffer_minutes, aliases) values
    (s1, c, 'General Consultation', 'Consultation', 'Consultation with the general physician.', 500, '', 15, 0,
      '{general,physician,general checkup,checkup,check up,fever,doctor consultation,ಸಾಮಾನ್ಯ,ತಪಾಸಣೆ,जनरल,सामान्य,जांच}'),
    (s2, c, 'Dental Consultation', 'Consultation', 'Dental examination and treatment planning.', 400, '', 30, 0,
      '{dental,dentist,tooth,teeth,daant,dant,hallu,ದಂತ,ಹಲ್ಲು,ಹಲ್ಲಿನ,दांत,दाँत,डेंटल}'),
    (s3, c, 'Teeth Cleaning', 'Treatment', 'Scaling and polishing.', 1200, '', 45, 0,
      '{cleaning,scaling,polishing,teeth cleaning,safai,ಸ್ವಚ್ಛ,ಕ್ಲೀನಿಂಗ್,सफाई,क्लीनिंग}'),
    (s4, c, 'Skin Consultation', 'Consultation', 'Consultation with the dermatologist.', 700, '', 20, 0,
      '{skin,derma,dermatology,dermatologist,acne,hair,chamadi,charma,twacha,ಚರ್ಮ,ಸ್ಕಿನ್,त्वचा,स्किन}'),
    (s5, c, 'Chemical Peel', 'Treatment', 'Superficial peel, performed after a skin consultation.', 2500, 'Final cost depends on the treatment area.', 45, 15,
      '{peel,chemical peel,ಪೀಲ್,पील}'),
    (s6, c, 'Follow-up Visit', 'Consultation', 'Review visit within 14 days of a general consultation.', 200, '', 15, 0,
      '{follow up,followup,follow-up,review,ಫಾಲೋ ಅಪ್,फॉलो अप}');
  insert into public.doctor_services (clinic_id, doctor_id, service_id) values
    (c, d1, s1), (c, d1, s6), (c, d2, s2), (c, d2, s3), (c, d3, s4), (c, d3, s5);

  for w in 1..6 loop
    insert into public.doctor_schedules (clinic_id, doctor_id, weekday, start_time, end_time) values (c, d1, w, '09:00', '13:00');
    if w < 6 then
      insert into public.doctor_schedules (clinic_id, doctor_id, weekday, start_time, end_time) values (c, d1, w, '17:00', '20:00'), (c, d2, w, '10:00', '13:30'), (c, d2, w, '15:00', '19:00');
    end if;
    if w in (1,3,5,6) then
      insert into public.doctor_schedules (clinic_id, doctor_id, weekday, start_time, end_time) values (c, d3, w, '10:00', '14:00');
    end if;
    if w in (2,4) then
      insert into public.doctor_schedules (clinic_id, doctor_id, weekday, start_time, end_time) values (c, d3, w, '15:00', '19:30');
    end if;
  end loop;

  insert into public.knowledge_base (clinic_id, category, question, answer, keywords) values
    (c, 'faq', 'Is parking available?', 'Yes, free parking for two-wheelers and cars is available in the basement.', '{parking,park,car,bike,gaadi,ಪಾರ್ಕಿಂಗ್,पार्किंग}'),
    (c, 'faq', 'Do you accept insurance?', 'We do not offer cashless insurance. We provide itemised bills that you can submit to your insurer for reimbursement.', '{insurance,cashless,mediclaim,bima,ವಿಮೆ,बीमा}'),
    (c, 'faq', 'Do you accept walk-in patients?', 'Walk-ins are welcome, but patients with appointments are seen first. Booking ahead avoids waiting.', '{walk in,walkin,walk-in,without appointment}'),
    (c, 'faq', 'Is the clinic wheelchair accessible?', 'Yes, there is a ramp at the entrance and a lift to all floors.', '{wheelchair,ramp,lift,accessible}'),
    (c, 'faq', 'Do you offer online or video consultations?', 'Video consultations are not available at the moment. All consultations are at the clinic.', '{online,video,teleconsultation,phone consultation}'),
    (c, 'faq', 'Do you treat children?', 'Our general physician sees children aged 5 and above. We do not have a paediatrician.', '{children,child,kid,kids,baby,paediatric,pediatric,ಮಕ್ಕಳು,बच्चा,बच्चे}'),
    (c, 'instruction', 'How should I prepare for teeth cleaning?', 'Please eat a light meal and brush before you come. No other preparation is needed.', '{prepare,preparation,before cleaning}'),
    (c, 'policy', 'What happens if I am late?', 'We hold your slot for 15 minutes. After that we will fit you in at the next available time that day.', '{late,delay,ತಡ,देर}');

  insert into public.message_templates (clinic_id, kind, language, wa_name)
  select c, k, l, 'clinic_' || k from unnest(array['confirmation','rescheduled','cancelled','clinic_rescheduled','clinic_cancelled','reminder']) k, unnest(array['en','hi','kn']) l;

  -- Synthetic patients with upcoming appointments (staff-created, so no reminders are sent to anyone).
  for i in 1..8 loop
    insert into public.patients (clinic_id, wa_id, name, preferred_language, is_synthetic, reminders_enabled)
    values (c, '9100000001' || lpad(i::text, 2, '0'), names[i], (array['en','hi','kn'])[1 + i % 3], true, false) returning id into pid;
    svc := (array[s1,s2,s4,s1,s3,s6,s4,s1])[i];
    select * into slot from public.get_available_slots(c, svc, null, base + (i / 3), base + 10, null, 0) offset (i * 3) limit 1;
    if slot.doctor_id is not null then
      r := public.create_appointment(c, pid, slot.doctor_id, svc, slot.starts_at, names[i], 'dashboard');
      update public.appointments set created_at = now() - make_interval(days => i) where id = (r->'appointment'->>'id')::uuid;
    end if;
  end loop;
end $$;
