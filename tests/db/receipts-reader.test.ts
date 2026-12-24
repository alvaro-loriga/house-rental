import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { admin, as, closeAll, createWorld, outcome, rpc, type World } from './helpers';

interface Receipts { version: number; properties: { id: string; name: string }[]; payments: Record<string, unknown>[] }
let w: World;
let reader: string;
beforeAll(async () => {
  w = await createWorld();
  reader = (await admin.query(`insert into auth.users (email) values ($1) returning id`, [`reader-${w.wsA}@example.test`])).rows[0].id;
  await admin.query(`insert into public.receipt_readers (workspace_id, user_id) values ($1, $2)`, [w.wsA, reader]);
});
afterAll(closeAll);

describe('receipts reader', () => {
  it('gets payments and stay dates of its workspace, without anything about the guests', async () => {
    const book = (user: string, property: string, guest: string) => rpc<string>(user, 'create_booking', { p_property_id: property, p_guest_id: guest, p_start_date: '2027-08-01', p_end_date: '2027-08-08', p_total_price: 700 });
    const id = await book(w.alice, w.propA, w.guests.ana);
    const other = await book(w.carol, w.propB, w.guestB);
    const pay = (user: string, booking: string, amount: number, type: string) => rpc<string>(user, 'record_payment', { p_booking_id: booking, p_amount: amount, p_payment_date: '2027-06-01', p_payment_method: 'bizum', p_payment_type: type, p_notes: 'private note' });
    const paid = await pay(w.alice, id, 200.5, 'deposit');
    const refund = await pay(w.alice, id, 50, 'refund');
    await rpc(w.alice, 'void_payment', { p_payment_id: refund, p_reason: 'mistake' });
    await pay(w.carol, other, 10, 'deposit');

    const r = await rpc<Receipts>(reader, 'rental_receipts');
    expect(r.payments).toHaveLength(2);
    expect(r.payments.find((p) => p.id === paid)).toEqual({ id: paid, property_id: w.propA, date: '2027-06-01', amount: '200.50', refund: false, voided: false, stay_start: '2027-08-01', stay_end: '2027-08-08', cancelled: false });
    expect(r.payments.find((p) => p.id === refund)).toMatchObject({ refund: true, voided: true });
    expect(r.properties.map((p) => p.id)).not.toContain(w.propB);
    expect(JSON.stringify(r)).not.toMatch(/private note|guest|phone|email/i);
  });

  it('sees and changes nothing else', async () => {
    const client = await as(reader);
    for (const t of ['workspaces', 'guests', 'properties', 'bookings', 'payments', 'v_bookings', 'v_payments', 'v_guests']) {
      expect((await client.query(`select * from public.${t}`)).rows, t).toHaveLength(0);
    }
    expect(await outcome(client.query(`select * from public.receipt_readers`))).toMatch(/permission denied/);
    expect(await outcome(client.query(`insert into public.guests (workspace_id, full_name) values ($1, 'x')`, [w.wsA]))).toMatch(/row-level security/);
    expect(await outcome(rpc(reader, 'create_booking', { p_property_id: w.propA, p_guest_id: w.guests.ana, p_start_date: '2040-01-01', p_end_date: '2040-01-02', p_total_price: 1 }))).toBe('NOT_A_MEMBER');
  });

  it('refuses everyone who is not a reader, and anonymous calls', async () => {
    expect(await outcome(rpc(w.mallory, 'rental_receipts'))).toBe('NOT_A_MEMBER');
    expect(await outcome(rpc(null, 'rental_receipts'))).toMatch(/permission denied/);
  });
});
