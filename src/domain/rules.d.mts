export function remaining(
  item: { id: string; capacity: number },
  bookings: readonly { itemId: string; status: string; quantity: number }[],
): number
export function validQuantity(n: unknown): n is number
export function canBook(n: unknown, free: number): boolean
export function validEmail(email: unknown): email is string
