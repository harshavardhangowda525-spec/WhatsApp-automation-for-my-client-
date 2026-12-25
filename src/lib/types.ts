export type Lang = 'en' | 'hi' | 'kn'
export type Role = 'owner' | 'admin' | 'receptionist'
export type Channel = 'whatsapp' | 'simulator'
export type NoticeKind = 'confirmation' | 'rescheduled' | 'cancelled' | 'clinic_rescheduled' | 'clinic_cancelled' | 'reminder'
export type EscalationReason = 'human_requested' | 'unanswered' | 'complaint' | 'booking_failure' | 'medical_advice' | 'emergency' | 'data_request'
export type AppointmentStatus = 'confirmed' | 'arrived' | 'completed' | 'cancelled' | 'no_show'

export interface Clinic {
  id: string; slug: string; name: string; description: string; address: string; maps_url: string; phone: string; email: string
  timezone: string; booking_prefix: string; slot_interval_minutes: number; min_notice_minutes: number; max_advance_days: number
  cancel_cutoff_minutes: number; max_active_bookings_per_number: number; payment_methods: string[]; appointment_policy: string
  cancellation_policy: string; pre_appointment_instructions: string; privacy_notice: string; emergency_number: string
  retention_days: number; is_demo: boolean
}
export interface AiSettings {
  clinic_id: string; auto_reply_enabled: boolean; receptionist_name: string; response_tone: 'warm' | 'professional' | 'concise'
  supported_languages: Lang[]; provider: 'auto' | 'groq' | 'gemini' | 'openai' | 'builtin'
  pause_on_complaint: boolean; pause_on_medical_advice: boolean; pause_on_unanswered: boolean; pause_on_booking_failure: boolean
  notify_confirmation: boolean; notify_reschedule: boolean; notify_cancellation: boolean; reminder_offsets_minutes: number[]
}
export interface Doctor { id: string; clinic_id: string; name: string; qualifications: string; specialization: string; bio: string; languages: string[]; aliases: string[]; active: boolean }
export interface Service { id: string; clinic_id: string; name: string; category: string; description: string; fee_inr: number | null; fee_note: string; duration_minutes: number; buffer_minutes: number; aliases: string[]; active: boolean }
export interface DoctorService { doctor_id: string; service_id: string; fee_inr: number | null }
export interface ClinicHour { id: string; weekday: number; opens: string; closes: string }
export interface DoctorSchedule { id: string; doctor_id: string; weekday: number; start_time: string; end_time: string }
export interface BlockedSlot { id: string; doctor_id: string | null; kind: string; starts_at: string; ends_at: string; reason: string }
export interface KbEntry { id: string; category: string; question: string; answer: string; keywords: string[]; active: boolean }
export interface Patient { id: string; clinic_id: string; wa_id: string; name: string; profile_name: string; preferred_language: Lang | null; reminders_enabled: boolean; opted_out_at: string | null; notice_sent_at: string | null; consented_at: string | null; is_synthetic: boolean }
export interface AppointmentInfo { id: string; booking_ref: string; patient_id: string; patient_name: string; doctor_id: string; doctor_name: string; service_id: string; service_name: string; starts_at: string; ends_at: string; status: AppointmentStatus; fee_inr: number | null }
export interface Slot { doctor_id: string; doctor_name: string; starts_at: string; ends_at: string }
export interface Conversation { id: string; clinic_id: string; patient_id: string; channel: Channel; status: 'open' | 'needs_human' | 'closed'; ai_paused: boolean; ai_paused_reason: string | null; language: Lang | null; state: FlowState; unread_count: number; last_inbound_at: string | null; last_message_at: string; last_message_preview: string }
export interface Draft { intent: 'create' | 'reschedule'; service_id?: string; doctor_id?: string; from?: string; to?: string; part?: DayPart; time?: string; starts_at?: string; patient_name?: string; appointment_id?: string }
export type DayPart = 'morning' | 'afternoon' | 'evening'
export interface FlowState { draft?: Draft; awaiting?: 'service' | 'date' | 'slot' | 'name' | 'cancel_which' | 'move_which'; at?: number; misses?: number }
export interface PendingAction { id: string; type: 'create' | 'reschedule' | 'cancel'; payload: Record<string, string>; origin_event_id: string | null; expires_at: string }

export interface Reply {
  text: string
  buttons?: { id: string; title: string }[]
  list?: { button: string; rows: { id: string; title: string; description?: string }[] }
}
export interface BookingResult { ok: boolean; error?: string; appointment?: AppointmentInfo; type?: string; payload?: Record<string, string>; replayed?: boolean }
