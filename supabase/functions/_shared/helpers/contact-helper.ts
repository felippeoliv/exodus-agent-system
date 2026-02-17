// =============================================================================
// CONTACT HELPER - Operacoes com contatos
// =============================================================================

import type { Contact } from "../types/index.ts";
import { supabase } from "../supabase.ts";
import { logger } from "../logger.ts";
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
 *
 * @param businessId UUID do business
 * @param phone Telefone (qualquer formato, sera normalizado)
 * @param name Nome do contato
 * @param email Email (opcional)
 * @returns Contact
 */
export async function getOrCreateContact(
  businessId: string,
  phone: string,
  name: string,
  email?: string,
): Promise<Contact> {
  // SEMPRE normaliza telefone para evitar duplicatas
  const normalizedPhone = normalizePhone(phone);

  // Busca existente
  const { data: existingContact } = await supabase
    .from("contacts")
    .select("*")
    .eq("business_id", businessId)
    .eq("phone", normalizedPhone)
    .single();

  if (existingContact) {
    // Verifica se precisa atualizar
    const updates: ContactUpdates = { updated_at: new Date().toISOString() };

    if (existingContact.name !== name) {
      updates.name = name;
    }

    if (email && existingContact.email !== email) {
      updates.email = email;
    }

    // Atualiza se houve mudancas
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

  // Cria novo contato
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
 *
 * @param businessId UUID do business
 * @param channel Canal de origem (whatsapp, instagram, webchat, email)
 * @param channelId Identificador no canal (phone, instagram_id, email, etc.)
 * @param name Nome do contato
 * @param email Email (opcional)
 * @param integrationId UUID da integration (opcional)
 * @returns Contact
 */
export async function getOrCreateContactByChannel(
  businessId: string,
  channel: string,
  channelId: string,
  name: string,
  email?: string,
  integrationId?: string,
): Promise<Contact> {
  // WhatsApp: delega para a função original (backward compat)
  if (channel === "whatsapp") {
    return getOrCreateContact(businessId, channelId, name, email);
  }

  // Outros canais: busca via contact_identifiers
  const { data: existingIdentifier } = await supabase
    .from("contact_identifiers")
    .select("contact_id, contacts(*)")
    .eq("business_id", businessId)
    .eq("channel", channel)
    .eq("value", channelId)
    .single();

  if (existingIdentifier?.contacts) {
    const contact = existingIdentifier.contacts as unknown as Contact;

    // Atualiza nome/email se mudou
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

  // Cria novo contato (sem telefone obrigatório)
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

  // Cria identifier para o canal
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
