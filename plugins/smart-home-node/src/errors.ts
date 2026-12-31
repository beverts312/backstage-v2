/**
 * An error whose message a provider wants users to see, such as that the vendor takes no
 * more requests for a while. So it must not have addresses, keys or the like.
 *
 * @public
 */
export class DeviceError extends Error {
  readonly name = 'DeviceError';
  /** The status of the response. */
  readonly status: number;

  /**
   * @param options - `status` is 502 by default, for a device that refused. Use 429 for a
   * rate limit, 409 if an admin has to do something first, and 503 for a device that is
   * offline.
   */
  constructor(
    message: string,
    options: { status?: 409 | 429 | 502 | 503 } = {},
  ) {
    super(message);
    this.status = options.status ?? 502;
  }
}
