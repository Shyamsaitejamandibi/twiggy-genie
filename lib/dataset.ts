/** The dataset files as provided, and how they map onto our tables. */
export type RawRestaurant = {
  id: string; name: string; city: string; cuisine: string; description: string;
  lat: number; lng: number; rating: number; open_hours: string; is_open: boolean; price_band: number;
};
export type RawDish = {
  id: string; restaurant_id: string; name: string; veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean; spice_level: number; allergens: string[]; price: number;
  prep_minutes: number; rating: number;
};

export const toRestaurant = ({ id, open_hours, is_open, price_band, ...rest }: RawRestaurant) => ({
  publicId: id, openHours: open_hours, isOpen: is_open, priceBand: price_band, ...rest,
});

export const toDish = (d: RawDish, city: string) => ({
  publicId: d.id, restaurantId: d.restaurant_id, city, name: d.name, vegType: d.veg_type,
  jainFriendly: d.jain_friendly, spiceLevel: d.spice_level, allergens: d.allergens,
  price: d.price, prepMinutes: d.prep_minutes, rating: d.rating,
});
