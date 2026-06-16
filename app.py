import requests
import xml.etree.ElementTree as ET
from bs4 import BeautifulSoup
from flask import Flask, render_template, jsonify, request
import logging

app = Flask(__name__)
logging.basicConfig(level=logging.INFO)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

def parse_feed_content(content_html):
    """
    Parses the HTML content of a release note entry and splits it into individual updates.
    Returns a list of updates, where each update contains:
      - type: e.g. "Feature", "Issue", "Deprecated", "Changed", or "General"
      - html: the HTML description
      - text: plain text description
    """
    if not content_html:
        return []
        
    soup = BeautifulSoup(content_html, 'html.parser')
    
    current_header = "General"
    current_body = []
    updates = []
    
    for child in soup.children:
        # Ignore top-level whitespace
        if child.name is None and not str(child).strip():
            continue
            
        if child.name in ['h1', 'h2', 'h3', 'h4', 'h5', 'h6']:
            if current_body:
                body_html = "".join(str(x) for x in current_body)
                body_text = "".join(x.get_text() if hasattr(x, 'get_text') else str(x) for x in current_body).strip()
                updates.append({
                    'type': current_header,
                    'html': body_html,
                    'text': body_text
                })
                current_body = []
            current_header = child.get_text().strip()
        else:
            current_body.append(child)
            
    if current_body:
        body_html = "".join(str(x) for x in current_body)
        body_text = "".join(x.get_text() if hasattr(x, 'get_text') else str(x) for x in current_body).strip()
        updates.append({
            'type': current_header,
            'html': body_html,
            'text': body_text
        })
        
    return updates

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def get_releases():
    try:
        response = requests.get(FEED_URL, timeout=15)
        response.raise_for_status()
        
        # Parse Atom feed XML
        root = ET.fromstring(response.content)
        ns = {'atom': 'http://www.w3.org/2005/Atom'}
        
        feed_title = root.find('atom:title', ns).text if root.find('atom:title', ns) is not None else "BigQuery Release Notes"
        feed_updated = root.find('atom:updated', ns).text if root.find('atom:updated', ns) is not None else ""
        
        entries = []
        raw_entries = root.findall('atom:entry', ns)
        
        for entry in raw_entries:
            title = entry.find('atom:title', ns).text if entry.find('atom:title', ns) is not None else ""
            entry_id = entry.find('atom:id', ns).text if entry.find('atom:id', ns) is not None else ""
            updated = entry.find('atom:updated', ns).text if entry.find('atom:updated', ns) is not None else ""
            
            # Find alternative link
            link_el = entry.find("atom:link[@rel='alternate']", ns)
            if link_el is None:
                link_el = entry.find("atom:link", ns)
            link_href = link_el.attrib.get('href', '') if link_el is not None else ""
            
            content_el = entry.find('atom:content', ns)
            content_html = content_el.text if content_el is not None else ""
            
            # Parse updates
            parsed_updates = parse_feed_content(content_html)
            
            # If no updates were parsed but content exists, put the whole content in
            if not parsed_updates and content_html:
                soup = BeautifulSoup(content_html, 'html.parser')
                parsed_updates = [{
                    'type': 'General',
                    'html': content_html,
                    'text': soup.get_text().strip()
                }]
                
            entries.append({
                'date': title,
                'id': entry_id,
                'updated': updated,
                'link': link_href,
                'updates': parsed_updates
            })
            
        return jsonify({
            'success': True,
            'title': feed_title,
            'updated': feed_updated,
            'entries': entries
        })
        
    except requests.exceptions.RequestException as e:
        app.logger.error(f"Network error fetching feed: {e}")
        return jsonify({
            'success': False,
            'error': f"Failed to fetch feed: {str(e)}"
        }), 502
    except ET.ParseError as e:
        app.logger.error(f"XML parsing error: {e}")
        return jsonify({
            'success': False,
            'error': f"Failed to parse XML: {str(e)}"
        }), 500
    except Exception as e:
        app.logger.error(f"Unexpected error: {e}")
        return jsonify({
            'success': False,
            'error': f"An unexpected error occurred: {str(e)}"
        }), 500

if __name__ == '__main__':
    app.run(debug=True, port=5000)
