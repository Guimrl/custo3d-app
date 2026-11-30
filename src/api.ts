/**
 * Cliente HTTP da custo3d-api. Envia o token da sessão em toda requisição e,
 * se a API responder 401, apaga a sessão e avisa o AuthProvider.
 * Em desenvolvimento usa "/api" (proxy do Vite); em produção, API_URL.
 */
// Remove barra final: "https://api.com/" + "/auth/login" viraria "//auth/login" e a chamada falharia.
const BASE_URL = (import.meta.env.API_URL || "/api").replace(/\/+$/, "");
const SESSION_KEY = "sessao";

export const AUTH_LOGOUT_EVENT = "auth:logout";

export interface User {
  id: string;
  username: string;
  name: string;
}

export interface Session {
  token: string;
  user: User;
}

export const readSession = (): Session | null => {
  try {
    const saved = localStorage.getItem(SESSION_KEY);

    return saved ? (JSON.parse(saved) as Session) : null;
  } catch {
    return null;
  }
};

export const writeSession = (session: Session | null) => {
  try {
    if (session) {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // Sem localStorage: o login dura só até fechar a aba.
  }
};

/** Erro da API com o status HTTP e o corpo da resposta (ex.: o que falta no estoque, no 409). */
export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;

  constructor(message: string, status: number, data: Record<string, unknown>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

const request = async <T>(
  method: string,
  url: string,
  body?: unknown,
): Promise<T> => {
  const headers: Record<string, string> = {};
  const token = readSession()?.token;

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${BASE_URL}${url}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (response.status === 401 && !url.startsWith("/auth/login")) {
    writeSession(null);
    window.dispatchEvent(new Event(AUTH_LOGOUT_EVENT));
  }

  // Resposta que não é JSON (ex.: a página do próprio front, quando API_URL não
  // foi configurada e /api cai no index.html) vira erro claro, não dado vazio.
  const isJson = (response.headers.get("content-type") ?? "").includes("application/json");
  if (!isJson && response.ok && response.status !== 204) {
    throw new ApiError(
      `A API não respondeu em ${BASE_URL}${url} (veio uma página em vez de dados). Confira a variável API_URL do front na Vercel.`,
      response.status,
      {},
    );
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new ApiError(data.message || `Erro ${response.status}`, response.status, data);
  }

  return data as T;
};

export const api = {
  get: <T>(url: string) => request<T>("GET", url),
  post: <T>(url: string, body: unknown = {}) => request<T>("POST", url, body),
  put: <T>(url: string, body: unknown) => request<T>("PUT", url, body),
  delete: (url: string) => request<{ message: string }>("DELETE", url),
};

/** Mensagem de um erro capturado num catch. */
export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
