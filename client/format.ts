export const formatPrice = (cents: number) => '$' + (cents / 100).toFixed(2);
export const stockText = (stock: number) => (stock > 0 ? 'In stock: ' + stock : 'Sold out');
