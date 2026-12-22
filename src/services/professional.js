// =====================================================================
// Alumni Community — Opportunities board and Marketplace
// ---------------------------------------------------------------------
// Opportunities: jobs, internships, gigs, tenders, mentorship and
// partnerships posted by members. Marketplace: products and services
// members sell to each other. Both use the shared table helper, so they
// work against Supabase or (demo mode) this browser's storage.
// =====================================================================

import { selectRows, insertRow, updateRows, deleteRows } from './db';
import { generateId } from '../utils/dbMapper';

const lower = (s) => String(s || '').trim().toLowerCase();
const clip = (s, n) => String(s || '').trim().slice(0, n);

/** True when an error means the table has not been created yet. */
export const isMissingTable = (err) =>
  /does not exist|relation .* not found|schema cache|Could not find the table/i.test(err?.message || '');

// ---------------------------------------------------------------------
// Opportunities
// ---------------------------------------------------------------------
const opportunityFromDb = (r) => ({
  id: r.id,
  type: r.type || 'job',
  title: r.title,
  organisation: r.organisation || '',
  location: r.location || '',
  workMode: r.work_mode || 'onsite',
  description: r.description || '',
  applyUrl: r.apply_url || '',
  contact: r.contact || '',
  deadline: r.deadline || null,
  posterEmail: r.poster_email,
  posterName: r.poster_name,
  posterMembership: r.poster_membership || null,
  status: r.status || 'open',
  createdAt: r.created_at,
});

export const fetchOpportunities = async () =>
  (await selectRows('community_opportunities', { order: [['created_at', false]] })).map(opportunityFromDb);

export const createOpportunity = async (poster, data) => {
  if (clip(data.title, 120).length < 3) throw new Error('Please add a title (at least 3 characters).');
  if (!clip(data.applyUrl, 500) && !clip(data.contact, 200)) {
    throw new Error('Add an application link or a contact so members can respond.');
  }
  return opportunityFromDb(
    await insertRow('community_opportunities', {
      id: generateId('opp'),
      type: data.type,
      title: clip(data.title, 120),
      organisation: clip(data.organisation, 120),
      location: clip(data.location, 120),
      work_mode: data.workMode,
      description: clip(data.description, 3000),
      apply_url: clip(data.applyUrl, 500),
      contact: clip(data.contact, 200),
      deadline: data.deadline || null,
      poster_email: lower(poster.email),
      poster_name: poster.name,
      poster_membership: poster.membershipCode || null,
      status: 'open',
    })
  );
};

export const setOpportunityStatus = async (id, status) => {
  const rows = await updateRows('community_opportunities', { id }, { status, updated_at: new Date().toISOString() });
  return rows[0] ? opportunityFromDb(rows[0]) : null;
};

export const deleteOpportunity = (id) => deleteRows('community_opportunities', { id });

// ---------------------------------------------------------------------
// Marketplace
// ---------------------------------------------------------------------
const listingFromDb = (r) => ({
  id: r.id,
  title: r.title,
  description: r.description || '',
  price: r.price === null || r.price === undefined || r.price === '' ? null : Number(r.price),
  currency: r.currency || 'USD',
  priceNote: r.price_note || '',
  category: r.category || 'other',
  condition: r.condition || '',
  location: r.location || '',
  imageUrl: r.image_url || null,
  contactPhone: r.contact_phone || '',
  sellerEmail: r.seller_email,
  sellerName: r.seller_name,
  sellerMembership: r.seller_membership || null,
  status: r.status || 'available',
  createdAt: r.created_at,
});

export const fetchListings = async () =>
  (await selectRows('community_listings', { order: [['created_at', false]] })).map(listingFromDb);

export const createListing = async (seller, data) => {
  if (clip(data.title, 100).length < 3) throw new Error('Please add a title (at least 3 characters).');
  const price = data.price === '' || data.price === null || data.price === undefined ? null : Number(data.price);
  if (price !== null && (!Number.isFinite(price) || price < 0)) throw new Error('Please enter a valid price.');
  return listingFromDb(
    await insertRow('community_listings', {
      id: generateId('lst'),
      title: clip(data.title, 100),
      description: clip(data.description, 2000),
      price,
      currency: data.currency || 'USD',
      price_note: clip(data.priceNote, 40),
      category: data.category,
      condition: data.condition || '',
      location: clip(data.location, 120),
      image_url: data.imageUrl || null,
      contact_phone: clip(data.contactPhone, 40),
      seller_email: lower(seller.email),
      seller_name: seller.name,
      seller_membership: seller.membershipCode || null,
      status: 'available',
    })
  );
};

export const setListingStatus = async (id, status) => {
  const rows = await updateRows('community_listings', { id }, { status, updated_at: new Date().toISOString() });
  return rows[0] ? listingFromDb(rows[0]) : null;
};

export const deleteListing = (id) => deleteRows('community_listings', { id });

/** wa.me link from a phone number in any common format, or null. */
export const whatsappLink = (phone, text = '') => {
  let digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('00')) digits = digits.slice(2);
  else if (digits.startsWith('0')) digits = `263${digits.slice(1)}`; // local Zimbabwe number
  if (digits.length < 9) return null;
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
};
