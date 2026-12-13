export function remaining(item, bookings) {
  return (
    item.capacity -
    bookings.reduce(
      (total, booking) =>
        booking.itemId === item.id && booking.status === 'active'
          ? total + booking.quantity
          : total,
      0,
    )
  )
}
export function validQuantity(n) {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 5
}
export function canBook(n, free) {
  return validQuantity(n) && n <= free
}
export function validEmail(email) {
  return (
    typeof email === 'string' &&
    email.length <= 120 &&
    /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)
  )
}
