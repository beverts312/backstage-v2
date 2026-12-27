export function createHelloActivities() {
  return {
    async sayHello(input: { name: string }): Promise<string> {
      return `Hello, ${input.name}!`;
    },
  };
}
