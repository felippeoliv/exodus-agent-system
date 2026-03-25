// =============================================================================
// TESTES UNITÁRIOS - _shared/utils
// =============================================================================
// Testa funções de validação, response e error handling

import { assertEquals, assertThrows } from "std-assert";
import {
  AppError,
  createErrorResponse,
  createSuccessResponse,
  ErrorCode,
  normalizePhone,
  safeValidate,
  sanitizeString,
  validate,
  validateEmail,
  validatePhone,
  validateURL,
  validateUUID,
  z,
} from "../_shared/utils/index.ts";

// =============================================================================
// VALIDATION.TS - Funções de validação
// =============================================================================

Deno.test("validateUUID: aceita UUID válido", () => {
  assertEquals(validateUUID("123e4567-e89b-12d3-a456-426614174000"), true);
  assertEquals(validateUUID("550e8400-e29b-41d4-a716-446655440000"), true);
});

Deno.test("validateUUID: rejeita UUID inválido", () => {
  assertEquals(validateUUID("not-a-uuid"), false);
  assertEquals(validateUUID("123"), false);
  assertEquals(validateUUID(""), false);
});

Deno.test("validateEmail: aceita email válido", () => {
  assertEquals(validateEmail("test@example.com"), true);
  assertEquals(validateEmail("user.name@domain.co.uk"), true);
  assertEquals(validateEmail("user+tag@example.com"), true);
});

Deno.test("validateEmail: rejeita email inválido", () => {
  assertEquals(validateEmail("not-an-email"), false);
  assertEquals(validateEmail("@example.com"), false);
  assertEquals(validateEmail("user@"), false);
  assertEquals(validateEmail(""), false);
});

Deno.test("validatePhone: aceita telefone válido", () => {
  assertEquals(validatePhone("+5511999999999"), true);
  assertEquals(validatePhone("5511999999999"), true);
  assertEquals(validatePhone("+1234567890123"), true);
});

Deno.test("validatePhone: rejeita telefone inválido", () => {
  assertEquals(validatePhone("123"), false);
  assertEquals(validatePhone("abc"), false);
  assertEquals(validatePhone(""), false);
});

Deno.test("normalizePhone: normaliza telefone brasileiro", () => {
  assertEquals(normalizePhone("+55 11 99999-9999"), "+5511999999999");
  // DDDs starting with 1 (11-19) must get country code added
  assertEquals(normalizePhone("(11) 99999-9999"), "+5511999999999");
  assertEquals(normalizePhone("11999999999"), "+5511999999999");
  // DDDs not starting with 1 also work correctly
  assertEquals(normalizePhone("21999999999"), "+5521999999999");
  // 10-digit (fixo): DDD (2) + numero (8)
  assertEquals(normalizePhone("1234567890"), "+551234567890");
  // Already has country code (13 digits): just add +
  assertEquals(normalizePhone("5511999999999"), "+5511999999999");
});

Deno.test("normalizePhone: preserva telefone com + ja existente", () => {
  // Already has + — return as-is (don't touch)
  assertEquals(normalizePhone("+1234567890"), "+1234567890");
  assertEquals(normalizePhone("+1 234 567 8901"), "+12345678901");
});

Deno.test("validateURL: aceita URL válida", () => {
  assertEquals(validateURL("https://example.com"), true);
  assertEquals(validateURL("http://localhost:3000"), true);
  assertEquals(validateURL("https://api.example.com/v1/data"), true);
});

Deno.test("validateURL: rejeita URL inválida", () => {
  assertEquals(validateURL("not-a-url"), false);
  assertEquals(validateURL("example.com"), false);
  assertEquals(validateURL(""), false);
});

Deno.test("sanitizeString: remove caracteres perigosos", () => {
  // Remove < e > (tags HTML)
  assertEquals(
    sanitizeString("<script>alert('xss')</script>"),
    "scriptalert('xss')/script",
  );
  // Preserva caracteres especiais que não são perigosos
  assertEquals(sanitizeString("Hello World"), "Hello World");
  // Faz trim de espaços nas bordas
  assertEquals(sanitizeString("  spaces  "), "spaces");
  // Remove javascript: protocol
  assertEquals(sanitizeString("javascript:alert(1)"), "alert(1)");
});

// =============================================================================
// VALIDATION.TS - Zod schemas e validate()
// =============================================================================

Deno.test("validate: valida dados corretamente", () => {
  const schema = z.object({
    name: z.string().min(1),
    age: z.number().positive(),
  });

  const result = validate({ name: "John", age: 30 }, schema);
  assertEquals(result.name, "John");
  assertEquals(result.age, 30);
});

Deno.test("validate: lança AppError para dados inválidos", () => {
  const schema = z.object({
    name: z.string().min(1),
    email: z.string().email(),
  });

  assertThrows(
    () => validate({ name: "", email: "invalid" }, schema),
    AppError,
  );
});

Deno.test("safeValidate: retorna success=true para dados válidos", () => {
  const schema = z.object({ id: z.string().uuid() });
  const result = safeValidate(
    { id: "123e4567-e89b-12d3-a456-426614174000" },
    schema,
  );

  assertEquals(result.success, true);
  if (result.success) {
    assertEquals(result.data.id, "123e4567-e89b-12d3-a456-426614174000");
  }
});

Deno.test("safeValidate: retorna success=false para dados inválidos", () => {
  const schema = z.object({ id: z.string().uuid() });
  const result = safeValidate({ id: "not-a-uuid" }, schema);

  assertEquals(result.success, false);
});

Deno.test("Zod schemas: uuidSchema valida corretamente", async () => {
  const { uuidSchema } = await import("../_shared/utils/index.ts");

  const valid = uuidSchema.safeParse("123e4567-e89b-12d3-a456-426614174000");
  assertEquals(valid.success, true);

  const invalid = uuidSchema.safeParse("not-a-uuid");
  assertEquals(invalid.success, false);
});

Deno.test("Zod schemas: emailSchema valida corretamente", async () => {
  const { emailSchema } = await import("../_shared/utils/index.ts");

  const valid = emailSchema.safeParse("test@example.com");
  assertEquals(valid.success, true);

  const invalid = emailSchema.safeParse("invalid-email");
  assertEquals(invalid.success, false);
});

Deno.test("Zod schemas: phoneSchema valida corretamente", async () => {
  const { phoneSchema } = await import("../_shared/utils/index.ts");

  const valid = phoneSchema.safeParse("+5511999999999");
  assertEquals(valid.success, true);

  const invalid = phoneSchema.safeParse("123");
  assertEquals(invalid.success, false);
});

// =============================================================================
// ERROR-HANDLER.TS - AppError e ErrorCode
// =============================================================================

Deno.test("AppError: cria erro com propriedades corretas", () => {
  const error = new AppError(
    ErrorCode.VALIDATION_ERROR,
    "Invalid input",
    400,
    { field: "email" },
  );

  assertEquals(error.code, ErrorCode.VALIDATION_ERROR);
  assertEquals(error.message, "Invalid input");
  assertEquals(error.statusCode, 400);
  assertEquals(error.context?.field, "email");
  assertEquals(error.name, "AppError");
});

Deno.test("AppError: usa statusCode padrão 500", () => {
  const error = new AppError(
    ErrorCode.PROCESSING_ERROR,
    "Something went wrong",
  );
  assertEquals(error.statusCode, 500);
});

Deno.test("ErrorCode: contém todos os códigos esperados", () => {
  assertEquals(ErrorCode.VALIDATION_ERROR, "VALIDATION_ERROR");
  assertEquals(ErrorCode.NOT_FOUND, "NOT_FOUND");
  assertEquals(ErrorCode.UNAUTHORIZED, "UNAUTHORIZED");
  assertEquals(ErrorCode.DATABASE_ERROR, "DATABASE_ERROR");
  assertEquals(ErrorCode.PLATFORM_ERROR, "PLATFORM_ERROR");
  assertEquals(ErrorCode.PROCESSING_ERROR, "PROCESSING_ERROR");
  assertEquals(ErrorCode.EXTERNAL_API_ERROR, "EXTERNAL_API_ERROR");
  assertEquals(ErrorCode.TIMEOUT, "TIMEOUT");
  assertEquals(ErrorCode.RATE_LIMITED, "RATE_LIMITED");
});

// =============================================================================
// RESPONSE.TS - createSuccessResponse e createErrorResponse
// =============================================================================

Deno.test("createSuccessResponse: cria resposta de sucesso", async () => {
  const response = createSuccessResponse({ id: "123", name: "Test" });

  assertEquals(response.status, 200);
  assertEquals(response.headers.get("Content-Type"), "application/json");

  const body = await response.json();
  assertEquals(body.success, true);
  assertEquals(body.data.id, "123");
  assertEquals(body.data.name, "Test");
});

Deno.test("createSuccessResponse: inclui elapsed_ms quando fornecido", async () => {
  const response = createSuccessResponse({ result: "ok" }, 42);

  const body = await response.json();
  assertEquals(body.success, true);
  assertEquals(body.elapsed_ms, 42);
});

Deno.test("createErrorResponse: cria resposta de erro", async () => {
  const response = createErrorResponse(
    ErrorCode.NOT_FOUND,
    404,
    "User not found",
  );

  assertEquals(response.status, 404);
  assertEquals(response.headers.get("Content-Type"), "application/json");

  const body = await response.json();
  assertEquals(body.success, false);
  assertEquals(body.error, ErrorCode.NOT_FOUND);
  assertEquals(body.message, "User not found");
});

Deno.test("createErrorResponse: usa status padrão 500", async () => {
  const response = createErrorResponse(ErrorCode.PROCESSING_ERROR);

  assertEquals(response.status, 500);

  const body = await response.json();
  assertEquals(body.error, ErrorCode.PROCESSING_ERROR);
});

// =============================================================================
// INTEGRAÇÃO - Fluxo completo de validação
// =============================================================================

Deno.test("Integração: valida payload de API com Zod e retorna resposta", async () => {
  // Schema de exemplo para criação de contato
  const createContactSchema = z.object({
    business_id: z.string().uuid(),
    name: z.string().min(1),
    phone: z.string().regex(/^\+?[1-9]\d{9,14}$/),
    email: z.string().email().optional(),
  });

  // Payload válido
  const validPayload = {
    business_id: "123e4567-e89b-12d3-a456-426614174000",
    name: "John Doe",
    phone: "+5511999999999",
    email: "john@example.com",
  };

  const result = validate(validPayload, createContactSchema);
  const response = createSuccessResponse({ contact: result });

  const body = await response.json();
  assertEquals(body.success, true);
  assertEquals(body.data.contact.name, "John Doe");
});

Deno.test("Integração: retorna erro para payload inválido", async () => {
  const createContactSchema = z.object({
    business_id: z.string().uuid(),
    name: z.string().min(1),
    phone: z.string().regex(/^\+?[1-9]\d{9,14}$/),
  });

  // Payload inválido
  const invalidPayload = {
    business_id: "not-a-uuid",
    name: "",
    phone: "123",
  };

  try {
    validate(invalidPayload, createContactSchema);
  } catch (error) {
    if (error instanceof AppError) {
      const response = createErrorResponse(
        error.code,
        error.statusCode,
        error.message,
      );
      const body = await response.json();

      assertEquals(body.success, false);
      assertEquals(body.error, ErrorCode.VALIDATION_ERROR);
      assertEquals(response.status, 400);
    }
  }
});
