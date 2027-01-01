export const productGroups = ['Knitwear','Shirts','Outerwear','Other']
export const productSizes = ['XXS','XS','S','M','L','XL','2XL','3XL','One size']
export const maxSide = 1024
export const maxPhotoBytes = 8 * 1024 * 1024
export const money = cents => '$' + (cents / 100).toFixed(cents % 100 ? 2 : 0)
