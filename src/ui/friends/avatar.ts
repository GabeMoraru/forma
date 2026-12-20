/** the letter on a person's round avatar: their name's first, upper case ('?' for none) */
export const avatarInitial = (name: string) => (name.trim()[0] || '?').toUpperCase();
