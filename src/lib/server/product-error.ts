/**
 * Maps known MySQL constraint/schema errors during admin product create/update
 * into safe, human-readable HTTP status + message + code objects.
 * Never leaks SQL queries, database credentials, or internal file paths.
 */
export interface ClassifiedDbError {
  statusCode: number;
  code: string;
  error: string;
  hint: string;
}

export function classifyProductDbError(err: unknown): ClassifiedDbError | null {
  if (!err || typeof err !== "object") return null;
  const e = err as { code?: string; errno?: number; sqlMessage?: string };
  const code = e.code || "";
  const errno = e.errno;
  const sqlMsg = typeof e.sqlMessage === "string" ? e.sqlMessage : "";

  if (code === "ER_DUP_ENTRY" || errno === 1062) {
    if (/slug/i.test(sqlMsg)) {
      return {
        statusCode: 409,
        code: "DUPLICATE_SLUG",
        error: "A product with this URL slug already exists.",
        hint: "Change the Product Title or customize the URL Slug so it is unique.",
      };
    }
    if (/sku/i.test(sqlMsg)) {
      return {
        statusCode: 409,
        code: "DUPLICATE_SKU",
        error: "A product color or variant with this SKU already exists.",
        hint: "Give each color/variant a unique SKU code and try saving again.",
      };
    }
    return {
      statusCode: 409,
      code: "DUPLICATE_ENTRY",
      error: "A duplicate value already exists in the catalog.",
      hint: "Check that the URL slug, color names, and SKUs are unique.",
    };
  }

  if (code === "ER_DATA_TOO_LONG" || errno === 1406) {
    return {
      statusCode: 400,
      code: "DATA_TOO_LONG",
      error: "One of the fields is longer than the allowed limit.",
      hint: "Shorten the title, slug, SKU, or dispatch timeline text and try again.",
    };
  }

  if (code === "ER_NO_REFERENCED_ROW_2" || errno === 1452) {
    return {
      statusCode: 400,
      code: "INVALID_REFERENCE",
      error: "A selected category or color reference does not exist in the database.",
      hint: "Re-select the category and verify all variant colors are still present.",
    };
  }

  if (code === "ER_BAD_NULL_ERROR" || errno === 1048) {
    return {
      statusCode: 400,
      code: "MISSING_REQUIRED_FIELD",
      error: "A required product field is missing.",
      hint: "Make sure Title, Description, Price, Stock, and Category are filled in.",
    };
  }

  if (code === "ER_BAD_FIELD_ERROR" || errno === 1054) {
    return {
      statusCode: 500,
      code: "SCHEMA_MISMATCH",
      error: "The database is missing a column expected by the product form.",
      hint: "Verify that all migrations in database/migrations/ have been applied to the local MySQL database.",
    };
  }

  if (code === "ECONNREFUSED" || code === "PROTOCOL_CONNECTION_LOST") {
    return {
      statusCode: 503,
      code: "DB_UNAVAILABLE",
      error: "Could not connect to the MySQL database.",
      hint: "Ensure the local MySQL server is running and try saving again.",
    };
  }

  return null;
}
