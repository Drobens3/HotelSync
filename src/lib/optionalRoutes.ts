/**
 * Routes whose screens are delivered by another engineer. import.meta.glob resolves to an empty
 * object when the file does not exist yet, so the build never breaks and the nav item / route
 * appear automatically once src/routes/HotelAgents.tsx lands.
 */
const found = import.meta.glob("../routes/HotelAgents.tsx");
export const hotelAgentsLoader = Object.values(found)[0] as (() => Promise<{ default: React.ComponentType }>) | undefined;
