import { HttpError } from "./http.js";

export const pearlModel = "@cf/openai/gpt-oss-120b";

export function modelContent(result) {
  const choice = result?.choices?.[0];
  if (choice?.finish_reason === "length") {
    throw new HttpError(502, "pearl ran out of room to finish the reply. try a shorter request.");
  }
  return choice?.message?.content ?? result?.response;
}
