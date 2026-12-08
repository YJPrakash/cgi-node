import { Component } from 'react';
import { renderToString } from 'react-dom/server';
import { hostname, userInfo } from 'os';
import CgiHttpContext from 'cgi-node';

const { request, response } = new CgiHttpContext();

class Greeting extends Component<{ name: string }> {
  render() {
    return <h1>Hello, {this.props.name}</h1>;
  }
}

function HelloMessage() {
  const names: string[] = [hostname(), userInfo().username];
  return (
    <div>
      {names.map((name: string, index: number) => (
        <Greeting name={name} key={index} />
      ))}
    </div>
  );
}

request.readPost(function main() {
  response.set('Content-Type', 'text/html; charset=utf-8');
  response.write('<!DOCTYPE html>' + renderToString(<HelloMessage />));
  response.end();
});
