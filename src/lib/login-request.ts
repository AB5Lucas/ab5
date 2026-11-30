/** A stuck request must not leave the sign-in form permanently disabled. */
export async function loginRequest<T>(request: Promise<T>, timeoutMs = 20000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([request, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("A entrada demorou mais que o esperado. Confira sua conexão e tente novamente.")), timeoutMs);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

/** Auth callbacks run inside the auth lock; route/query reads must start after it is released. */
export function deferAuthRefresh(refresh: () => void) {
  return setTimeout(refresh, 0);
}