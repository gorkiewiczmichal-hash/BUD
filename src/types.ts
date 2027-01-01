export type DocType = 'paragon' | 'faktura' | 'umowa' | 'plan' | 'zwrot'
export type Kind = 'material' | 'robocizna' | 'transport' | 'narzedzia'
export type SplitMode = 'single' | 'equal' | 'area' | 'manual'
export type Status = 'zaplacone' | 'zamowione' | 'plan'
export interface Settings { id: number; total_budget: number | null; reserve_pct: number; last_download_at: string | null }
export interface Member { user_id: string; name: string }
export interface Room { id: string; name: string; floor: number; area_m2: number | null; height_m: number | null; budget: number | null; notes: string; sort: number }
export interface Stage { id: string; name: string; sort: number; budget: number | null; start_date: string | null; days: number; dry_days: number; depends_on: string[]; done: boolean }
export interface Category { id: string; name: string; sort: number; budget: number | null }
export interface Contractor { id: string; name: string; kind: 'wykonawca' | 'sklep'; phone: string; notes: string }
export interface Doc { id: string; type: DocType; number: string; doc_date: string; contractor_id: string | null; refund_of: string | null; notes: string; created_by: string | null; created_at: string; updated_at: string }
export interface Item { id: string; document_id: string; sort: number; description: string; quantity: number | null; unit: string; budget: number | null; offer: number | null; amount: number | null; vat_rate: number | null; kind: Kind; category_id: string | null; stage_id: string | null; split_mode: SplitMode }
export interface Split { item_id: string; room_id: string | null; amount: number }
export interface Payment { id: string; document_id: string; amount: number; due_date: string | null; paid_date: string | null; note: string }
export interface Photo { id: string; document_id: string | null; defect_id: string | null; room_id: string | null; stage_id: string | null; wall: string; caption: string; category_id: string | null; folder: string | null; public_id: string; created_at: string }
export type PhotoOwner = Partial<Pick<Photo, 'document_id' | 'defect_id' | 'room_id' | 'stage_id' | 'wall' | 'caption' | 'category_id'>>
export interface PhotoCategory { id: string; name: string; sort: number }
export type BuyStatus = 'do_kupienia' | 'zamowione' | 'dostarczone'
export interface Buy { id: string; name: string; quantity: string; room_id: string | null; stage_id: string | null; need_by: string | null; lead_days: number; status: BuyStatus; notes: string }
export interface Offer { id: string; contractor: string; prices: Record<string, number | null>; notes: string }
export interface Quote { id: string; name: string; lines: { id: string; name: string }[]; offers: Offer[]; chosen: string | null; created_at: string; updated_at: string }
export type DefectStatus = 'otwarta' | 'poprawiona' | 'odebrana'
export interface Defect { id: string; description: string; room_id: string | null; contractor_id: string | null; due_date: string | null; status: DefectStatus; created_at: string }
export interface Data { version: 2; settings: Settings; members: Member[]; rooms: Room[]; stages: Stage[]; categories: Category[]; contractors: Contractor[]; documents: Doc[]; items: Item[]; splits: Split[]; payments: Payment[]; shopping: Buy[]; quotes: Quote[]; defects: Defect[]; photo_categories: PhotoCategory[]; photos: Photo[] }

export type SaveItem = Omit<Item, 'document_id'> & { splits: { room_id: string | null; amount: number }[] }
export interface SaveDoc { id: string; type: DocType; number: string; doc_date: string; contractor_id: string | null; refund_of: string | null; notes: string; items: SaveItem[]; payments: Omit<Payment, 'document_id'>[] }
export type Table = 'rooms' | 'stages' | 'categories' | 'contractors' | 'shopping' | 'quotes' | 'defects' | 'photo_categories'

export const KINDS: Record<Kind, string> = { material: 'Materiał', robocizna: 'Robocizna', transport: 'Transport', narzedzia: 'Narzędzia' }
export const DOC_TYPES: Record<DocType, string> = { paragon: 'Paragon', faktura: 'Faktura', umowa: 'Umowa', plan: 'Plan', zwrot: 'Zwrot' }
export const STATUSES: Record<Status, string> = { zaplacone: 'Zapłacone', zamowione: 'Zamówione, do zapłaty', plan: 'Plan' }
export const BUY: Record<BuyStatus, string> = { do_kupienia: 'Do kupienia', zamowione: 'Zamówione', dostarczone: 'Dostarczone' }
export const DEFECT: Record<DefectStatus, string> = { otwarta: 'Do poprawy', poprawiona: 'Poprawiona, do sprawdzenia', odebrana: 'Odebrana' }
