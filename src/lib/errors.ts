export class AppError extends Error {
  name = "AppError";
  constructor(public code:string,message:string,public status=400,public fieldErrors?:Record<string,string[]>) {
    super(message);
    this.name = "AppError";
  }
}

function isAppError(err: unknown): err is AppError {
  if (err instanceof AppError) return true;
  if (err && typeof err === "object" && "code" in err && "status" in err && typeof (err as any).status === "number") {
    return true;
  }
  return false;
}

export const errorResponse=(error:unknown)=>{
  const correlationId=crypto.randomUUID();
  if(isAppError(error)) {
    return Response.json({error:{code:error.code,message:error.message,fieldErrors:error.fieldErrors??{},correlationId}},{status:error.status});
  }
  if (error && typeof error === "object" && "flatten" in error && typeof (error as any).flatten === "function") {
    const flattened = (error as any).flatten();
    const fieldErrors = (flattened.fieldErrors as Record<string, string[]>) ?? {};
    const firstErrorMessage =
      Object.values(fieldErrors).flat()[0] ||
      (flattened.formErrors as string[])?.[0] ||
      "The submitted data is invalid.";

    return Response.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: firstErrorMessage,
          fieldErrors,
          correlationId,
        },
      },
      { status: 422 }
    );
  }

  if (error instanceof Error && error.name === "ZodError") {
    return Response.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: error.message || "The submitted data is invalid.",
          fieldErrors: {},
          correlationId,
        },
      },
      { status: 422 }
    );
  }
  
  // Prisma unique-constraint violation: tell the user WHICH value already exists instead of a generic 500.
  if (error && typeof error === "object" && (error as any).code === "P2002") {
    const target = (error as any).meta?.target;
    const fields = (Array.isArray(target) ? target : [target]).filter(Boolean).map(String).join(", ");
    console.error(`[UNIQUE_CONFLICT ${correlationId}] ${fields}`, error);
    return Response.json(
      { error: { code: "DUPLICATE_VALUE", message: fields ? `A record with the same ${fields} already exists.` : "A record with the same unique value already exists.", fieldErrors: {}, correlationId } },
      { status: 409 }
    );
  }

  console.error(`[INTERNAL_ERROR ${correlationId}]:`, error);

  return Response.json({error:{code:"INTERNAL_ERROR",message:"The request could not be completed.",fieldErrors:{},correlationId}},{status:500});
};
