const words = /[\p{L}\p{N}]+/gu
const ignore = new Set("the and with for from that are this into they have been has was were their which those these using than".split(" "))

export function highlightParts(text: string, other: string) {
  const shared = new Set(other.toLowerCase().match(words))
  return text.split(/([\p{L}\p{N}]+)/u).map(part => {
    const word = part.toLowerCase()
    const meaningful = (word.length > 2 && !ignore.has(word)) || /\d/.test(word)
    return { text: part, shared: meaningful && shared.has(word) }
  })
}
