// =============================================================================
// CONTACT SERVICE - Operacoes com contatos
// =============================================================================

import type { Contact } from "../types/index.ts";
import { supabase } from "../core/supabase.ts";
import { logger } from "../core/logger.ts";
import { normalizePhone } from "../utils/phone.ts";

/** Interface para updates de contato */
interface ContactUpdates {
  updated_at: string;
  name?: string;
  email?: string;
  [key: string]: string | undefined;
}

/**
 * Busca ou cria contato
 * Atualiza nome/email se mudou
 * SEMPRE normaliza telefone para formato E.164 (+XXXXXXXXXXX)
 */
export async function getOrCreateContact(
  businessId: string,
  phone: string,
  name: string,
  email?: string,
): Promise<Contact> {
  const normalizedPhone = normalizePhone(phone);

  const { data: existingContact } = await supabase
    .from("contacts")
    .select("*")
    .eq("business_id", businessId)
    .eq("phone", normalizedPhone)
    .single();

  if (existingContact) {
    const updates: ContactUpdates = { updated_at: new Date().toISOString() };

    if (existingContact.name !== name) {
      updates.name = name;
    }

    if (email && existingContact.email !== email) {
      updates.email = email;
    }

    if (Object.keys(updates).length > 1) {
      await supabase
        .from("contacts")
        .update(updates)
        .eq("id", existingContact.id);

      logger.info("Contact updated", {
        data: {
          contactId: existingContact.id,
          updates: Object.keys(updates).filter((k) => k !== "updated_at"),
        },
      });

      return { ...existingContact, ...updates };
    }

    return existingContact;
  }

  const { data: newContact, error } = await supabase
    .from("contacts")
    .insert({
      business_id: businessId,
      phone: normalizedPhone,
      name,
      email: email || null,
      status: "active",
    })
    .select()
    .single();

  if (error) {
    logger.error("Failed to create contact", {
      data: {
        businessId,
        phone: normalizedPhone,
        error: error.message,
      },
    });
    throw error;
  }

  logger.success("Contact created", {
    data: {
      contactId: newContact.id,
      phone: normalizedPhone,
    },
  });

  return newContact;
}

/**
 * Busca ou cria contato usando identificador de canal.
 * Para WhatsApp, delega para getOrCreateContact (backward compat).
 * Para outros canais, usa contact_identifiers para lookup.
 */
export async function getOrCreateContactByChannel(
  businessId: string,
  channel: string,
  channelId: string,
  name: string,
  email?: string,
  integrationId?: string,
): Promise<Contact> {
  if (channel === "whatsapp") {
    return getOrCreateContact(businessId, channelId, name, email);
  }

  const { data: existingIdentifier } = await supabase
    .from("contact_identifiers")
    .select("contact_id, contacts(*)")
    .eq("business_id", businessId)
    .eq("channel", channel)
    .eq("value", channelId)
    .single();

  if (existingIdentifier?.contacts) {
    const contact = existingIdentifier.contacts as unknown as Contact;

    const updates: ContactUpdates = { updated_at: new Date().toISOString() };
    if (contact.name !== name) updates.name = name;
    if (email && contact.email !== email) updates.email = email;

    if (Object.keys(updates).length > 1) {
      await supabase
        .from("contacts")
        .update(updates)
        .eq("id", contact.id);

      logger.info("Contact updated via channel identifier", {
        data: {
          contactId: contact.id,
          channel,
          updates: Object.keys(updates).filter((k) => k !== "updated_at"),
        },
      });

      return { ...contact, ...updates };
    }

    return contact;
  }

  const { data: newContact, error } = await supabase
    .from("contacts")
    .insert({
      business_id: businessId,
      phone: null,
      name,
      email: email || null,
      status: "active",
    })
    .select()
    .single();

  if (error) {
    logger.error("Failed to create contact for channel", {
      data: { businessId, channel, channelId, error: error.message },
    });
    throw error;
  }

  const { error: identifierError } = await supabase
    .from("contact_identifiers")
    .insert({
      contact_id: newContact.id,
      business_id: businessId,
      channel,
      value: channelId,
      integration_id: integrationId || null,
    });

  if (identifierError) {
    logger.warn("Failed to create contact identifier", {
      data: {
        contactId: newContact.id,
        channel,
        channelId,
        error: identifierError.message,
      },
    });
  }

  logger.success("Contact created via channel identifier", {
    data: { contactId: newContact.id, channel, channelId },
  });

  return newContact;
}
