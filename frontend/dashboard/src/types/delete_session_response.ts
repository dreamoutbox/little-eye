/**
 * Response payload returned by `DELETE /v1/sessions/:id`.
 */
export interface DeleteSessionResponse {
  /** Deletion acknowledgement status (`"deleted"`). */
  status: string;
  /** UUID of the deleted session. */
  session_id: string;
}
