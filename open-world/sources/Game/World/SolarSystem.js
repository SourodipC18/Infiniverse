// The solid islands and reduced gravity differences are intentional arcade rules.
export const SOLAR = {
    sun: {
        name: 'Sun', region: 'Corona Isles', route: 'south', gravity: 1.18,
        ground: '#e23913', ridges: '#fff697', grass: '#ed7420',
        shore: ['#ffda63', '#ff5414', '#b31c11'], canopy: ['#ec3a18', '#ffbf32', '#fff2a4'],
        sky: '#fa4b21', haze: '#ffcb57', light: '#ffca76', shadow: '#c03045', drift: [0.5, 2.8]
    },
    mercury: {
        name: 'Mercury', region: 'Silver Caldera', route: 'west', gravity: .74,
        ground: '#554e56', ridges: '#ddd6cb', grass: '#918c98',
        shore: ['#b2a898', '#565771', '#201d37'], canopy: ['#565474', '#b5bcc6', '#ffd991'],
        sky: '#141630', haze: '#b8afbb', light: '#ffefd4', shadow: '#51467f', drift: [1, -.4]
    },
    venus: {
        name: 'Venus', region: 'Amber Canopy', route: 'south', gravity: .94,
        ground: '#b25724', ridges: '#ffdc86', grass: '#de9a41',
        shore: ['#ffda79', '#d07136', '#8e3f44'], canopy: ['#a34525', '#ffc846', '#ffe8ad'],
        sky: '#f68544', haze: '#ffde85', light: '#ffdaa1', shadow: '#ab4c67', drift: [2, .14]
    },
    earth: {
        name: 'Earth', region: 'Home Island', route: 'east', gravity: 1,
        ground: '#256eb4', ridges: '#8fce78'
    },
    mars: {
        name: 'Mars', region: 'Rust Valley', route: 'west', gravity: .78,
        ground: '#932d1f', ridges: '#ff9060', grass: '#c25232',
        shore: ['#ed9764', '#86516a', '#352546'], canopy: ['#8d2337', '#ee6036', '#69c5bc'],
        sky: '#dd5646', haze: '#feb681', light: '#ffb9a2', shadow: '#733a8c', drift: [4, -.26]
    },
    jupiter: {
        name: 'Jupiter', region: 'Storm Belt', route: 'south', gravity: 1.23,
        ground: '#9e5139', ridges: '#ffe0ba', grass: '#d9987e',
        shore: ['#ffe6b7', '#b75138', '#482c63'], canopy: ['#98334d', '#fbad76', '#f9f2d1'],
        sky: '#884660', haze: '#ffd0a5', light: '#ffdfbe', shadow: '#673456', drift: [-6, -.55]
    },
    saturn: {
        name: 'Saturn', region: 'Ringlight Bay', route: 'east', gravity: 1.06,
        ground: '#b68855', ridges: '#f9e3ac', grass: '#c9ae76',
        shore: ['#ffe0a6', '#947abd', '#443274'], canopy: ['#825486', '#fabe7b', '#fbe5ba'],
        sky: '#68528d', haze: '#ffe6ad', light: '#ffe6b7', shadow: '#7345ab', drift: [-1, .6]
    },
    uranus: {
        name: 'Uranus', region: 'Glacier Gardens', route: 'north', gravity: .9,
        ground: '#408d9a', ridges: '#c2ffef', grass: '#7cd9cc',
        shore: ['#e1faf7', '#40b8ce', '#164f87'], canopy: ['#319db3', '#a6f5ee', '#f6ffff'],
        sky: '#2b92ae', haze: '#c7ffff', light: '#b6ffff', shadow: '#3477a7', drift: [1.1, -1.2]
    },
    neptune: {
        name: 'Neptune', region: 'Midnight Shoals', route: 'north', gravity: 1.12,
        ground: '#1e37a1', ridges: '#729aff', grass: '#4864ba',
        shore: ['#98bfff', '#3947b7', '#1d1958'], canopy: ['#3630a1', '#559eff', '#8ff4ff'],
        sky: '#1d1878', haze: '#557cff', light: '#91baff', shadow: '#472591', drift: [-4, -1]
    }
}
