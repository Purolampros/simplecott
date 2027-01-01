const publicImage = (fileName) => `${import.meta.env.BASE_URL}${fileName}`;

export const products = [];

export const categories = [
  {
    name: "Agbada",
    image: publicImage("agbada1.jpg"),
    position: "center",
  },
  {
    name: "Senator",
    image: publicImage("senator1.jpg"),
    position: "center",
  },
];

export const traditionalWear = [
  {
    name: "Agbada",
    images: [
      { src: publicImage("agbada1.jpg"), alt: "Agbada style 1" },
      { src: publicImage("agbada11.jpg"), alt: "Agbada style 11" },
      { src: publicImage("agbada2.jpg"), alt: "Agbada style 2" },
      { src: publicImage("agbada3.jpg"), alt: "Agbada style 3" },
      {
        src: publicImage("motion_photo_7789654195765422705.jpg"),
        alt: "Agbada featured style",
      },
    ],
  },
  {
    name: "Senator",
    images: [
      { src: publicImage("senator1.jpg"), alt: "Senator style 1" },
      { src: publicImage("senator2.jpg"), alt: "Senator style 2" },
      { src: publicImage("senator3.jpg"), alt: "Senator style 3" },
    ],
  },
];

export const collections = [
  {
    title: "The everyday uniform",
    subtitle: "Good things, worn on repeat.",
    image: publicImage("simple collection 1.jpg"),
    category: "Agbada",
  },
  {
    title: "City in motion",
    subtitle: "Made for getting there.",
    image: publicImage("simple collection 2.jpg"),
    category: "Senator",
  },
  {
    title: "Easy by nature",
    subtitle: "Room to be yourself.",
    image: publicImage("simple collection 3.jpg"),
    category: "Agbada",
  },
];

export const naira = (amount) =>
  new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  })
    .format(amount)
    .replace("NGN", "₦");
